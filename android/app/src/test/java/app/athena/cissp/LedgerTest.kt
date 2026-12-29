package app.athena.cissp

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class LedgerTest {
    @get:Rule val folder = TemporaryFolder()

    @Test fun `keeps the latest progress, whatever happened before`() {
        val file = File(folder.root, "progress.json")
        assertNull(Ledger(file).read())
        Ledger(file).write("one")
        Ledger(file).write("é two")
        // The phone stopped in the middle of a write.
        File(file.path + ".new").writeText("tw")
        assertEquals("é two", Ledger(file).read())
        Ledger(file).write("three")
        assertEquals("three", Ledger(file).read())
    }
}
