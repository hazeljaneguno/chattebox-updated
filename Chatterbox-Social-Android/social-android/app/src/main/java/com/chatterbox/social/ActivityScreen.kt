package com.chatterbox.social

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
internal fun ActivityScreen(model: SocialViewModel, onPerson: (Person) -> Unit) {
    OutlinedButton(onClick = model::refresh, enabled = !model.refreshing) { Text("Refresh activity") }
    val requests = model.connections?.incoming.orEmpty()
    val followers = model.home?.followers.orEmpty()
    val invitations = model.home?.invitations.orEmpty()
    if (model.home != null && model.connections != null && requests.isEmpty() && followers.isEmpty() && invitations.isEmpty()) {
        Text("You're caught up.")
    }
    if (requests.isNotEmpty()) Heading("Friend requests")
    requests.forEach { person ->
        Panel {
            PersonRow(person, model.origin, "Sent you a friend request") { onPerson(person) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = !model.busy, onClick = { model.friendship(person, "confirm") }) { Text("Confirm") }
                OutlinedButton(enabled = !model.busy, onClick = { model.friendship(person, "decline") }) { Text("Decline") }
            }
        }
    }
    if (followers.isNotEmpty()) Heading(if (model.home?.me?.creator == true) "Creator followers" else "Followers")
    followers.forEach { person ->
        Panel {
            PersonRow(person, model.origin, "Started following you") { onPerson(person) }
            if (!person.following) OutlinedButton(enabled = !model.busy, onClick = { model.follow(person) }) { Text("Follow back") }
        }
    }
    if (invitations.isNotEmpty()) Heading("Page invitations")
    invitations.forEach { invite ->
        Panel {
            Text(invite.name, fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (action in listOf("join", "decline")) {
                    OutlinedButton(enabled = !model.busy, onClick = {
                        model.change("/api/social/discover/invitations/${invite.id}", body = json("action" to action))
                    }) { Text(if (action == "join") "Join page" else "Decline") }
                }
            }
        }
    }
}
