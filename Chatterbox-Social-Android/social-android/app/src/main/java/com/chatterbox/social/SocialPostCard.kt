package com.chatterbox.social

import android.content.Intent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

@Composable
internal fun SocialPostCard(post: Post, origin: String, onAuthor: (() -> Unit)? = null) {
    val context = LocalContext.current
    var expanded by remember(post) { mutableStateOf(false) }
    val longCaption = post.text.length > 240
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            PersonRow(post.author, origin, post.date, onClick = onAuthor)
            if (post.text.isNotBlank()) {
                Spacer(Modifier.height(8.dp))
                Text(
                    if (longCaption && !expanded) post.text.take(240).trimEnd() + "…" else post.text,
                    style = MaterialTheme.typography.bodyLarge,
                )
                if (longCaption) {
                    TextButton(onClick = { expanded = !expanded }) {
                        Text(if (expanded) "Show less" else "Read more")
                    }
                }
            }
        }
        post.media?.let { PostMediaView(it, origin) }
        TextButton(
            modifier = Modifier.padding(horizontal = 8.dp),
            onClick = {
                val mediaLink = post.media?.let { origin.trimEnd('/') + it.url }
                val content = listOfNotNull(post.text.takeIf { it.isNotBlank() }, mediaLink).joinToString("\n")
                context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, content)
                }, "Share post"))
            },
        ) { Text("Share") }
    }
}
