package app.athena.cissp

import java.io.File
import java.io.FileOutputStream
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.READ

/**
 * A second copy of the learner's progress. The page's own storage reaches the disk a little later: an answer given just before the battery
 * dies was lost. Here a write returns once the disk has it, and a write cut in the middle leaves the previous copy whole.
 */
class Ledger(private val file: File) {
    @Synchronized
    fun write(text: String) {
        val next = File(file.path + ".new")
        FileOutputStream(next).use { it.write(text.toByteArray()); it.fd.sync() }
        Files.move(next.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        // Without this, a power cut brings the previous copy back.
        FileChannel.open(file.toPath().parent, READ).use { it.force(true) }
    }

    @Synchronized
    fun read(): String? = if (file.exists()) file.readText() else null
}
