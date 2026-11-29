package com.chatterbox.social

import android.content.Context
import android.net.Uri
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import coil.compose.SubcomposeAsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

internal data class PostMedia(val url: String, val kind: String)

internal fun JSONObject.readPostMedia(): PostMedia? {
    val media = optJSONObject("media") ?: return null
    val url = media.optString("url")
    val kind = media.optString("kind")
    return if (url.startsWith("/uploads/") && kind in listOf("image", "video")) {
        PostMedia(url, kind)
    } else null
}

private const val MAX_POST_MEDIA_BYTES = 10 * 1024 * 1024
private val postMediaClient = OkHttpClient.Builder().callTimeout(90, TimeUnit.SECONDS).build()
private val supportedPostMedia = setOf("image/jpeg", "image/png", "image/webp", "video/mp4")

internal suspend fun uploadSocialPost(
    context: Context,
    origin: String,
    token: String,
    text: String,
    uri: Uri,
    path: String = "/api/social/discover/posts",
) = withContext(Dispatchers.IO) {
    val base = origin.toHttpUrlOrNull()?.takeIf {
        it.isHttps && it.username.isEmpty() && it.password.isEmpty()
    } ?: throw IOException("Enter a valid HTTPS backend URL.")
    val url = base.newBuilder().encodedPath(path).query(null).fragment(null).build()
    val resolver = context.contentResolver
    val type = resolver.getType(uri)?.takeIf { it in supportedPostMedia }
        ?: throw IOException("Choose a JPEG, PNG, WebP, or MP4 file.")
    val bytes = resolver.openInputStream(uri)?.use { input ->
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (true) {
            val count = input.read(buffer)
            if (count == -1) break
            if (output.size() + count > MAX_POST_MEDIA_BYTES) {
                throw IOException("Choose a file 10 MB or smaller.")
            }
            output.write(buffer, 0, count)
        }
        output.toByteArray()
    } ?: throw IOException("Unable to open the selected file.")
    val body = MultipartBody.Builder().setType(MultipartBody.FORM)
        .addFormDataPart("text", text)
        .addFormDataPart("file", "attachment", bytes.toRequestBody(type.toMediaType()))
        .build()
    val request = Request.Builder().url(url)
        .header("Authorization", "Bearer $token")
        .header("X-Chatterbox-Native", "android")
        .post(body)
        .build()
    postMediaClient.newCall(request).execute().use { response ->
        if (!response.isSuccessful) {
            val raw = response.body?.string().orEmpty()
            val message = runCatching { JSONObject(raw).optString("message") }.getOrNull()
            throw ApiException(response.code, message?.takeIf { it.isNotBlank() }
                ?: "Could not publish this post (${response.code}).")
        }
    }
}

@Composable
internal fun PostMediaView(media: PostMedia, origin: String) {
    val url = origin.toHttpUrlOrNull()?.resolve(media.url)?.toString() ?: return
    if (media.kind == "image") {
        SubcomposeAsyncImage(
            model = url,
            contentDescription = "Post photo",
            modifier = Modifier.fillMaxWidth().aspectRatio(1f),
            contentScale = ContentScale.Fit,
            loading = { CircularProgressIndicator(Modifier.size(24.dp)) },
            error = { Text("Photo unavailable") },
        )
    } else {
        var playing by remember(url) { mutableStateOf(false) }
        var failed by remember(url) { mutableStateOf(false) }
        var player by remember(url) { mutableStateOf<VideoView?>(null) }
        DisposableEffect(player) {
            val activePlayer = player
            onDispose { activePlayer?.stopPlayback() }
        }
        if (playing) {
            key(url) {
                AndroidView(
                    modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
                    factory = { context ->
                        VideoView(context).apply {
                            setMediaController(MediaController(context))
                            setOnPreparedListener { start() }
                            setOnErrorListener { _, _, _ ->
                                failed = true
                                playing = false
                                player = null
                                true
                            }
                            setVideoURI(Uri.parse(url))
                            player = this
                        }
                    },
                )
            }
        } else {
            OutlinedButton(onClick = { playing = true }) {
                Text(if (failed) "Retry video" else "Play video")
            }
        }
    }
}
