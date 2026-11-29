package com.chatterbox.social

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.ui.platform.LocalContext
import coil.compose.SubcomposeAsyncImage
import androidx.compose.ui.layout.ContentScale
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
internal fun Feed(
    model: SocialViewModel,
    onPerson: (Person) -> Unit,
    onDiscover: () -> Unit,
) {
    val home = model.home
    var draft by rememberSaveable { mutableStateOf("") }
    var composing by rememberSaveable { mutableStateOf(false) }

    var selectedMedia by remember { mutableStateOf<Uri?>(null) }
    val context = LocalContext.current
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) selectedMedia = uri
    }

    Panel {
        if (home != null) PersonRow(home.me, model.origin) { onPerson(home.me) }
        OutlinedButton(
            onClick = { composing = true },
            enabled = home != null,
            modifier = Modifier.fillMaxWidth(),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Text(if (draft.isBlank() && selectedMedia == null) "Share an update" else "Continue your draft")
        }
    }

    val people = model.connections?.friends.orEmpty().ifEmpty {
        model.connections?.suggestions.orEmpty()
    }
    if (people.isNotEmpty()) {
        Panel {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("People", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold)
                TextButton(onClick = onDiscover) { Text("Discover") }
            }
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(people.distinctBy(Person::id), key = { it.id }) { person ->
                    Surface(
                        onClick = { onPerson(person) },
                        modifier = Modifier.width(92.dp),
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                    ) {
                        Column(
                            Modifier.padding(horizontal = 8.dp, vertical = 12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Avatar(person, model.origin, 48)
                            Text(person.name, style = MaterialTheme.typography.labelMedium,
                                maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }

    if (home != null) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Recent posts", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold)
            TextButton(onClick = model::refresh, enabled = !model.refreshing) { Text("Refresh") }
        }
        if (home.posts.isEmpty()) {
            Surface(shape = RoundedCornerShape(24.dp)) {
                Column(
                    Modifier.fillMaxWidth().background(
                        Brush.linearGradient(listOf(Color(0xFFDFE7FF), Color(0xFFF2EDFF)))
                    ).padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Heading("No posts yet")
                    Text("Share the first update.")
                    TextButton(onClick = { composing = true }) { Text("Write a post") }
                }
            }
        }
        home.posts.forEach { post ->
            SocialPostCard(post, model.origin) { onPerson(post.author) }
        }
    }

    if (composing) {
        AlertDialog(
            onDismissRequest = { if (!model.busy) composing = false },
            title = { Text("Create post") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it.take(1200) },
                        enabled = !model.busy,
                        label = { Text("Your update") },
                        minLines = 3,
                        maxLines = 6,
                        modifier = Modifier.fillMaxWidth(),
                        supportingText = { Text("${draft.length}/1200") },
                    )
                    selectedMedia?.let { uri ->
                        if (context.contentResolver.getType(uri)?.startsWith("image/") == true) {
                            SubcomposeAsyncImage(
                                model = uri,
                                contentDescription = "Selected photo",
                                modifier = Modifier.fillMaxWidth().height(104.dp),
                                contentScale = ContentScale.Fit,
                                error = { Text("Photo preview unavailable") },
                            )
                        } else {
                            Text("Video attached")
                        }
                        TextButton(onClick = { selectedMedia = null }, enabled = !model.busy) {
                            Text("Remove attachment")
                        }
                    }
                    OutlinedButton(
                        onClick = { picker.launch(arrayOf("image/jpeg", "image/png", "image/webp", "video/mp4")) },
                        enabled = !model.busy,
                    ) { Text(if (selectedMedia == null) "Add photo or video" else "Change attachment") }
                    model.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            confirmButton = {
                Button(
                    enabled = !model.busy && (draft.isNotBlank() || selectedMedia != null),
                    onClick = {
                        model.publishPost(draft.trim(), selectedMedia) {
                            draft = ""
                            selectedMedia = null
                            composing = false
                        }
                    },
                ) { Text(if (model.busy) "Posting…" else "Post") }
            },
            dismissButton = {
                TextButton(onClick = { composing = false }, enabled = !model.busy) { Text("Close") }
            },
        )
    }
}
