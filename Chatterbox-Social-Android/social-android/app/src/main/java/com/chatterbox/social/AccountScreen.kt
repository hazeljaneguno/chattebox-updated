package com.chatterbox.social

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier

@Composable
internal fun Account(model: SocialViewModel, onConfigure: () -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    var description by rememberSaveable { mutableStateOf("") }
    model.home?.me?.let { me ->
        Panel {
            PersonRow(me, model.origin)
            OutlinedButton(enabled = !model.busy, onClick = {
                model.change("/api/social/discover/profile", "PATCH", json("digitalCreator" to !me.creator))
            }) { Text(if (me.creator) "Switch to personal profile" else "Become a digital creator") }
        }
    }
    Panel {
        Heading("Create a page")
        OutlinedTextField(name, { name = it.take(80) }, label = { Text("Page name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(description, { description = it.take(240) }, label = { Text("Description") }, modifier = Modifier.fillMaxWidth())
        Button(enabled = !model.busy && name.isNotBlank(), onClick = {
            model.change("/api/social/discover/pages", body = json("name" to name, "description" to description)) {
                name = ""; description = ""
            }
        }) { Text("Create page") }
    }
    model.home?.pages.orEmpty().filter(Page::owned).forEach { PageCard(model, it) }
    OutlinedButton(onClick = onConfigure) { Text("Chatterbox link settings") }
    TextButton(enabled = !model.busy, onClick = model::logout) { Text("Sign out") }
}
