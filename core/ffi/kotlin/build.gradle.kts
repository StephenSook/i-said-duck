import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
        allWarningsAsErrors = true
    }
}

sourceSets.main { kotlin.srcDir("src/generated") }

val jna = "net.java.dev.jna:jna:5.19.1"

dependencies {
    // An app adds the same version with @aar, which holds the parts for a phone. See README.md.
    compileOnly(jna)
    testImplementation(jna)
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
}

// This folder is core/ffi/kotlin, wherever the build that uses it starts.
val repo = projectDir.resolve("../../..").canonicalFile
val target = providers.environmentVariable("CARGO_TARGET_DIR").map(::File).orElse(repo.resolve("core/target")).map { it.resolve("debug") }

tasks.test {
    // Inside the app's own build there may be no Rust, so these tests run only on their own. CI does that.
    enabled = project == rootProject
    useJUnitPlatform()
    systemProperty("repo", repo.path)
    systemProperty("jna.library.path", target.get().path)
    inputs.files(target.map { it.resolve(System.mapLibraryName("duck_core")) })
    inputs.files(repo.resolve("contracts/fixtures"), repo.resolve("contracts/constants.json"), repo.resolve("core/ffi/cases"))
    testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
}
