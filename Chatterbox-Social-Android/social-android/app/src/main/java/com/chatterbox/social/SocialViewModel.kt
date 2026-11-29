package com.chatterbox.social

import android.app.Application
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class SocialViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = application.getSharedPreferences("social", 0)
    private val api = SocialApi()
    var origin by mutableStateOf(prefs.getString("origin", DEFAULT_API) ?: DEFAULT_API)
        private set
    var messengerUrl by mutableStateOf(prefs.getString("messenger", "").orEmpty())
        private set
    private var token = readToken()
    var signedIn by mutableStateOf(token.isNotEmpty())
        private set
    var home by mutableStateOf<Discovery?>(null)
        private set
    var searchResults by mutableStateOf<Discovery?>(null)
        private set
    var connections by mutableStateOf<Connections?>(null)
        private set
    var query by mutableStateOf("")
        private set
    var busy by mutableStateOf(false)
        private set
    var refreshing by mutableStateOf(false)
        private set
    var notice by mutableStateOf<String?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    private var refreshJob: Job? = null
    private var searchJob: Job? = null

    init {
        if (signedIn) refresh()
    }

    fun authenticate(endpoint: String, identity: String, password: String, username: String?) = action {
        val server = endpoint.trim()
        val credentials = if (username == null) json("login" to identity.trim(), "password" to password)
        else json("email" to identity.trim(), "username" to username.trim(), "password" to password)
        val route = if (username == null) "login" else "signup"
        token = api.request(server, "", "/api/auth/$route", "POST", credentials).getString("token")
        origin = server
        prefs.edit().putString("origin", server).apply()
        runCatching { storeToken(token) }.onFailure { notice = "Signed in. This device could not save the session." }
        signedIn = true
        refresh()
    }

    fun saveMessenger(url: String) {
        messengerUrl = url.trim()
        prefs.edit().putString("messenger", messengerUrl).apply()
    }

    fun logout() {
        refreshJob?.cancel()
        searchJob?.cancel()
        prefs.edit().remove("token").remove("iv").apply()
        token = ""
        signedIn = false
        home = null
        connections = null
        searchResults = null
        query = ""
        refreshing = false
        error = null
        notice = null
    }

    fun refresh() {
        if (!signedIn) return
        refreshJob?.cancel()
        refreshJob = viewModelScope.launch {
            refreshing = true
            error = null
            try {
                home = api.discovery(api.request(origin, token, "/api/social/discover"))
                connections = api.connections(api.request(origin, token, "/api/social"))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                handleFailure(failure)
            } finally {
                refreshing = false
            }
        }
    }

    fun search(value: String) {
        query = value
        searchResults = null
        searchJob?.cancel()
        if (value.isBlank()) return
        searchJob = viewModelScope.launch {
            error = null
            try {
                delay(220)
                searchResults = api.discovery(api.request(origin, token, "/api/social/discover", query = value.trim()))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                handleFailure(failure)
            }
        }
    }

    fun change(path: String, method: String = "POST", body: JSONObject? = null, done: () -> Unit = {}) = action {
        api.request(origin, token, path, method, body)
        done()
        refresh()
        if (query.isNotBlank()) search(query)
    }

    fun publishPost(text: String, media: android.net.Uri?, done: () -> Unit) {
        if (media == null) {
            change("/api/social/discover/posts", body = json("text" to text), done = done)
            return
        }

        action {
            uploadSocialPost(
                getApplication<android.app.Application>(),
                origin,
                token,
                text,
                media,
            )
            done()
            refresh()
            if (query.isNotBlank()) search(query)
        }
    }

    fun uploadCreatorCover(uri: android.net.Uri) = action {
        uploadSocialPost(
            getApplication<android.app.Application>(),
            origin,
            token,
            "",
            uri,
            path = "/api/social/discover/profile/cover",
        )
        refresh()
    }

    fun follow(person: Person) = change("/api/social/discover/links/follow/${person.id}", "PUT",
        json("active" to !person.following))

    fun friendship(person: Person, action: String) = change("/api/social/${person.id}/$action") {
        notice = when (action) {
            "request" -> "Friend request sent."
            "confirm" -> "Friend request confirmed."
            else -> "Friend request declined."
        }
    }

    private fun action(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        notice = null
        viewModelScope.launch {
            try {
                block()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                handleFailure(failure)
            } finally {
                busy = false
            }
        }
    }

    private fun handleFailure(failure: Exception) {
        if (failure is ApiException && failure.status == 401 && signedIn) {
            logout()
            error = "Your session expired. Sign in again."
        } else {
            error = failure.message ?: "Could not reach Chatterbox."
        }
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val alias = "ChatterboxSocialSession"
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
        }.generateKey()
    }

    private fun readToken(): String = runCatching {
        val saved = prefs.getString("token", null) ?: return ""
        val iv = Base64.decode(prefs.getString("iv", null) ?: return "", Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        cipher.doFinal(Base64.decode(saved, Base64.NO_WRAP)).decodeToString()
    }.getOrDefault("")

    private fun storeToken(token: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        prefs.edit().putString("token", Base64.encodeToString(cipher.doFinal(token.encodeToByteArray()), Base64.NO_WRAP))
            .putString("iv", Base64.encodeToString(cipher.iv, Base64.NO_WRAP)).apply()
    }
}
