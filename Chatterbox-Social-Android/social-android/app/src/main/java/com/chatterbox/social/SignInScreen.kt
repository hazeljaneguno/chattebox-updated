package com.chatterbox.social

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.filled.Email
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

@Composable
internal fun SignIn(model: SocialViewModel) {
    var signup by rememberSaveable { mutableStateOf(false) }
    var identity by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var endpoint by rememberSaveable { mutableStateOf(model.origin) }
    var editEndpoint by rememberSaveable { mutableStateOf(false) }
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.safeDrawingPadding().imePadding().verticalScroll(rememberScrollState())
            .padding(24.dp).widthIn(max = 500.dp).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Spacer(Modifier.height(24.dp))
            Text("Chatterbox Social", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(if (signup) "Create your Chatterbox account" else "Sign in with your Chatterbox account")
            if (signup) OutlinedTextField(username, { username = it }, label = { Text("Username") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(identity, { identity = it }, label = { Text(if (signup) "Email" else "Username or email") },
                singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(password, { password = it }, label = { Text("Password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth())
            model.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Button(onClick = { model.authenticate(endpoint, identity, password, username.takeIf { signup }) },
                enabled = !model.busy && identity.isNotBlank() && password.isNotEmpty() && (!signup || username.isNotBlank()),
                modifier = Modifier.fillMaxWidth()) {
                Text(if (model.busy) "Connecting…" else if (signup) "Create account" else "Sign in")
            }
            TextButton(onClick = { signup = !signup }, enabled = !model.busy) {
                Text(if (signup) "I already have an account" else "Create an account")
            }
            TextButton(onClick = { editEndpoint = !editEndpoint }) { Text("Backend address") }
            if (editEndpoint) OutlinedTextField(endpoint, { endpoint = it }, label = { Text("HTTPS backend URL") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), singleLine = true, modifier = Modifier.fillMaxWidth())
        }
    }
}
