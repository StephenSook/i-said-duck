import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins { alias(libs.plugins.kotlin.jvm) }

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin {
    sourceSets.named("test") { kotlin.srcDir("src/sharedTest/kotlin") }
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
        allWarningsAsErrors = true
    }
}

dependencies {
    implementation(project(":core"))
    implementation(libs.serialization.json)
    testImplementation(kotlin("test"))
    testImplementation(libs.jna)
}

val repo: File = rootDir.resolve("../..").canonicalFile
val folder = providers.environmentVariable("DUCK_CORE_LIB").orNull
val library: String = System.mapLibraryName("duck_core")

tasks.test {
    useJUnitPlatform()
    systemProperty("repo", repo.path)
    inputs.files(repo.resolve("contracts/fixtures/nearby/round.json"), repo.resolve("content/made-up/nearby-wire.json"))
    systemProperty("jna.library.path", folder.orEmpty())
    if (!folder.isNullOrBlank()) inputs.files(File(folder, library))
    testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
}
