import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The rules of a round. Plain Kotlin, so its tests need no phone and no Android.
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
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

dependencies {
    implementation(libs.serialization.json)
    testImplementation(kotlin("test"))
}

// The tests read the website's own files, so nothing here can drift from it.
val repo: File = rootDir.resolve("../..").canonicalFile

tasks.test {
    useJUnitPlatform()
    systemProperty("repo", repo.path)
    inputs.file(repo.resolve("server/rounds/made-up.json")).withPathSensitivity(PathSensitivity.RELATIVE)
    for (shared in listOf("reader/cases/shared", "content/made-up", "contracts/constants.json", "contracts/fixtures", "NOTICE.md", "web/src")) {
        inputs.files(repo.resolve(shared)).withPathSensitivity(PathSensitivity.RELATIVE)
    }
    inputs.files(fileTree(rootDir) { include("**/*.kt", "**/*.kts", "**/*.xml", "**/*.toml", "**/*.py"); exclude("**/build/**") })
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
