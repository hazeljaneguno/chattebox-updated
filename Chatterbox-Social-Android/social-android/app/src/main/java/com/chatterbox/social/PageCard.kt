package com.chatterbox.social

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier

@Composable
internal fun PageCard(model: SocialViewModel, page: Page) {
    var inviteName by remember(page.id) { mutableStateOf("") }
    var inviteOpen by remember(page.id) { mutableStateOf(false) }
    Panel {
        Heading(page.name)
        if (page.description.isNotBlank()) Text(page.description)
        Text("${page.members} members")
        if (!page.owned) {
            OutlinedButton(enabled = !model.busy, onClick = {
                model.change("/api/social/discover/links/join/${page.id}", "PUT", json("active" to !page.joined))
            }) { Text(if (page.joined) "Leave page" else "Join page") }
        } else {
            TextButton(onClick = { inviteOpen = !inviteOpen }) { Text(if (inviteOpen) "Cancel" else "Invite a friend") }
            if (inviteOpen) {
                OutlinedTextField(inviteName, { inviteName = it }, label = { Text("Find a friend") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                val friends = model.connections?.friends.orEmpty().filter { it.name.contains(inviteName.trim(), ignoreCase = true) }
                if (friends.isEmpty()) Text("No matching friends.")
                friends.take(8).forEach { person ->
                    OutlinedButton(enabled = !model.busy, onClick = {
                        model.change("/api/social/discover/pages/${page.id}/invite", body = json("recipientId" to person.id)) {
                            inviteOpen = false
                        }
                    }) { Text("Invite ${person.name}") }
                }
            }
        }
    }
}
