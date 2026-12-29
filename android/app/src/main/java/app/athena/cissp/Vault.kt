package app.athena.cissp

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Keeps the Mistral key, encrypted by a key that never leaves the phone's secure hardware. */
class Vault(context: Context) {
    private val file = context.getSharedPreferences("vault", Context.MODE_PRIVATE)

    fun has() = file.contains(NAME)

    fun put(secret: String) {
        if (secret.isEmpty()) return file.edit { remove(NAME) }
        val cipher = Cipher.getInstance(AES).apply { init(Cipher.ENCRYPT_MODE, key()) }
        file.edit { putString(NAME, Base64.encodeToString(cipher.iv + cipher.doFinal(secret.toByteArray()), Base64.NO_WRAP)) }
    }

    /** Null when there is no key, or when the phone can no longer decrypt it. */
    fun get(): String? {
        val sealed = Base64.decode(file.getString(NAME, null) ?: return null, Base64.NO_WRAP)
        return try {
            val cipher = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, IV)) }
            String(cipher.doFinal(sealed, IV, sealed.size - IV))
        } catch (_: GeneralSecurityException) {
            file.edit { remove(NAME) }
            null
        }
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(NAME, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply {
            init(
                KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
        }.generateKey()
    }

    private companion object {
        const val NAME = "mistral"
        const val STORE = "AndroidKeyStore"
        const val AES = "AES/GCM/NoPadding"
        const val IV = 12
    }
}
