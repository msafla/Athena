import groovy.json.JsonSlurper
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The signing key stays outside the repository. Its description file is named by ATHENA_SIGNING.
val signing = System.getenv("ATHENA_SIGNING")?.let { path -> Properties().apply { file(path).inputStream().use(::load) } }

// One version for the PC and the phone: that of package.json. 2.2.0 gives the code 20200.
val release = (JsonSlurper().parse(file("../../package.json")) as Map<*, *>)["version"] as String

android {
    namespace = "app.athena.cissp"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        applicationId = "app.athena.cissp"
        minSdk = 31
        targetSdk = 36
        versionCode = release.split(".").fold(0) { code, part -> code * 100 + part.toInt() }
        versionName = release
    }
    if (signing != null) signingConfigs.create("release") {
        storeFile = file(signing.getProperty("storeFile"))
        storePassword = signing.getProperty("storePassword")
        keyAlias = signing.getProperty("keyAlias")
        keyPassword = signing.getProperty("storePassword")
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            // The same source must give the same app here and in CI, which compares them.
            vcsInfo.include = false
            signingConfig = signingConfigs.findByName("release")
        }
    }
    // The page built by `npm run build` is packaged as is.
    sourceSets["main"].assets.srcDir("../../dist")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint { abortOnError = true }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.4")
    implementation("androidx.webkit:webkit:1.14.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
