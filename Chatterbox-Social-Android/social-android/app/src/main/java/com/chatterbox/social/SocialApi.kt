package com.chatterbox.social

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

internal const val DEFAULT_API = "https://chattebox-updated-1.onrender.com"

internal data class Person(
    val id: String,
    val name: String,
    val photo: String,
    val creator: Boolean,
    val followers: Int?,
    val following: Boolean,
    val shared: Int,
    val creatorBio: String = "",
    val creatorCategory: String = "",
    val creatorCover: String = "",
)

internal data class Post(
    val author: Person,
    val text: String,
    val date: String,
    val media: PostMedia? = null,
)
internal data class Page(val id: String, val name: String, val description: String, val members: Int, val joined: Boolean, val owned: Boolean)
internal data class Invitation(val id: String, val name: String)
internal data class Discovery(
    val me: Person,
    val people: List<Person>,
    val posts: List<Post>,
    val pages: List<Page>,
    val followers: List<Person>,
    val invitations: List<Invitation>,
)
internal data class Connections(
    val suggestions: List<Person>,
    val friends: List<Person>,
    val incoming: List<Person>,
    val sent: List<Person>,
)

internal class ApiException(val status: Int, message: String) : Exception(message)

internal class SocialApi {
    private val client = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    suspend fun request(
        origin: String, token: String, path: String, method: String = "GET",
        body: JSONObject? = null, query: String? = null,
    ): JSONObject = withContext(Dispatchers.IO) {
        val base = origin.toHttpUrlOrNull()?.takeIf { it.isHttps && it.username.isEmpty() && it.password.isEmpty() }
            ?: throw IOException("Enter a valid HTTPS backend URL.")
        val url = base.newBuilder().encodedPath(path).query(null).fragment(null).apply {
            if (query != null) addQueryParameter("q", query)
        }.build()
        val request = Request.Builder().url(url).header("X-Chatterbox-Native", "android").apply {
            if (token.isNotEmpty()) header("Authorization", "Bearer $token")
        }.method(method, (body ?: JSONObject()).toString().toRequestBody(jsonType).takeUnless { method == "GET" })
        client.newCall(request.build()).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val payload = runCatching { JSONObject(raw) }.getOrNull()
            if (!response.isSuccessful) throw ApiException(response.code,
                payload?.optString("message")?.takeIf { it.isNotBlank() } ?: "$method ${url.host}${url.encodedPath} failed (${response.code}).")
            payload ?: throw IOException("The server did not return Chatterbox data. Check the backend address.")
        }
    }

    fun discovery(value: JSONObject) = Discovery(
        me = person(value.getJSONObject("me")),
        people = value.objects("people").map(::person),
        posts = value.objects("posts").map { Post(person(it.getJSONObject("author")), it.optString("text"), it.optString("date").take(10)) },
        pages = value.objects("pages").map { Page(it.getString("id"), it.getString("name"), it.optString("description"),
            it.optInt("members"), it.optBoolean("joined"), it.optBoolean("owned")) },
        followers = value.objects("followers").map(::person),
        invitations = value.objects("invitations").map { Invitation(it.getString("id"), it.getString("name")) },
    )

    fun connections(value: JSONObject) = Connections(
        value.objects("suggestions").map(::person), value.objects("friends").map(::person),
        value.objects("incoming").map(::person), value.objects("sent").map(::person),
    )

    private fun person(value: JSONObject) = Person(
        value.getString("id"),
        value.optString("username", "Chatterbox user"),
        value.optString("profilePicture"),
        value.optBoolean("digitalCreator"),
        if (value.has("followers")) value.optInt("followers") else null,
        value.optBoolean("following"),
        value.optInt("sharedGroupCount"),
        creatorBio = value.optString("creatorBio"),
        creatorCategory = value.optString("creatorCategory"),
        creatorCover = value.optString("creatorCover"),
    )
}

private fun JSONObject.objects(key: String): List<JSONObject> {
    val array = optJSONArray(key) ?: return emptyList()
    return (0 until array.length()).mapNotNull(array::optJSONObject)
}

internal fun json(vararg entries: Pair<String, Any>) = JSONObject().apply {
    entries.forEach { (key, value) -> put(key, value) }
}
