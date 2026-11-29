package com.chatterbox.social

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.layout.ContentScale
import coil.compose.SubcomposeAsyncImage
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.unit.dp

@Composable
internal fun ProfileScreen(model: SocialViewModel, person: Person, onMessage: () -> Unit) {
    val ownsProfile = person.id == model.home?.me?.id
    var editing by rememberSaveable(person.id) { mutableStateOf(false) }
    var filter by rememberSaveable(person.id) { mutableStateOf("All") }
    val coverPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null && ownsProfile && person.creator) model.uploadCreatorCover(uri)
    }
    if (person.creator) {
        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Box(Modifier.fillMaxWidth().height(226.dp)) {
                Box(Modifier.fillMaxWidth().height(174.dp).background(
                    Brush.linearGradient(listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary))
                )) {
                    if (person.creatorCover.startsWith("/uploads/")) {
                        SubcomposeAsyncImage(
                            model = model.origin.trimEnd('/') + person.creatorCover,
                            contentDescription = "Creator cover",
                            modifier = Modifier.fillMaxSize(),
                            contentScale = ContentScale.Crop,
                            loading = {},
                            error = {},
                        )
                    }
                }
                Box(
                    Modifier.align(Alignment.BottomStart).padding(start = 20.dp)
                        .size(106.dp).background(MaterialTheme.colorScheme.surface, CircleShape)
                        .border(3.dp, MaterialTheme.colorScheme.primary, CircleShape),
                    contentAlignment = Alignment.Center,
                ) { Avatar(person, model.origin, 92) }
            }
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(person.name, style = MaterialTheme.typography.headlineSmall)
                Text(person.creatorCategory.ifBlank { "Digital creator" }, color = MaterialTheme.colorScheme.primary)
                Text("${person.followers ?: 0} followers", style = MaterialTheme.typography.labelLarge)
                if (person.creatorBio.isNotBlank()) Text(person.creatorBio)
                if (ownsProfile) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { editing = true }, enabled = !model.busy) { Text("Edit profile") }
                        TextButton(onClick = {
                            coverPicker.launch(arrayOf("image/jpeg", "image/png", "image/webp"))
                        }, enabled = !model.busy) { Text("Change cover") }
                    }
                }
            }
        }
    }
    if (editing && ownsProfile && person.creator) {
        var category by remember { mutableStateOf(person.creatorCategory) }
        var bio by remember { mutableStateOf(person.creatorBio) }
        AlertDialog(
            onDismissRequest = { if (!model.busy) editing = false },
            title = { Text("Edit creator profile") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(category, { category = it.take(40) }, label = { Text("Category") }, singleLine = true)
                    OutlinedTextField(bio, { bio = it.take(240) }, label = { Text("Bio") }, maxLines = 4)
                    model.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            confirmButton = {
                Button(enabled = !model.busy, onClick = {
                    model.change("/api/social/discover/profile", "PATCH",
                        json("creatorCategory" to category, "creatorBio" to bio)) { editing = false }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { editing = false }, enabled = !model.busy) { Text("Close") } },
        )
    }
    if (!person.creator || !ownsProfile) Panel {
        if (!person.creator) {
        Box(Modifier.fillMaxWidth().height(110.dp).clip(RoundedCornerShape(16.dp))
            .background(Brush.linearGradient(listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primaryContainer))))
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Avatar(person, model.origin, 96)
            Heading(person.name)
            if (person.creator) Text("Digital creator")
            person.followers?.let { Text("$it followers") }
        }
        }
        if (!ownsProfile) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onMessage) { Text("Message") }
                OutlinedButton(enabled = !model.busy, onClick = { model.follow(person) }) {
                    Text(if (person.following) "Unfollow" else "Follow")
                }
            }
            val connections = model.connections
            when {
                connections == null -> Unit
                connections.friends.any { it.id == person.id } -> Text("Friends")
                connections.sent.any { it.id == person.id } -> Text("Friend request sent")
                connections.incoming.any { it.id == person.id } -> OutlinedButton(enabled = !model.busy,
                    onClick = { model.friendship(person, "confirm") }) { Text("Confirm friend request") }
                else -> OutlinedButton(enabled = !model.busy, onClick = { model.friendship(person, "request") }) { Text("Add friend") }
            }
        }
    }
    Heading("Posts")
    if (person.creator) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("All", "Photos", "Videos").forEach { tab ->
                FilterChip(selected = filter == tab, onClick = { filter = tab }, label = { Text(tab) })
            }
        }
    }
    val posts = model.home?.posts.orEmpty().filter { post ->
        post.author.id == person.id && (!person.creator || when (filter) {
            "Photos" -> post.media?.kind == "image"
            "Videos" -> post.media?.kind == "video"
            else -> true
        })
    }
    if (posts.isEmpty()) Text("No posts to show.")
    posts.forEach { post -> SocialPostCard(post, model.origin) }
}
