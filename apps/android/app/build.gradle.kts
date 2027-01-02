import com.android.build.api.artifact.SingleArtifact
import com.android.build.api.variant.HostTestBuilder
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.net.URI
import java.util.zip.ZipFile
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

/** Copies the website's own files into the app. The build stops if a round in them does not say it is made up. */
@CacheableTask
abstract class CopyShared : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val texts: ConfigurableFileCollection

    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val season: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @TaskAction
    fun copy() {
        fun json(name: String): Any? = JsonSlurper().parse(texts.files.single { it.name == name })
        fun check(name: String, thing: Any?) {
            if ((thing as Map<*, *>)["madeUp"] != true) throw GradleException("$name does not say \"madeUp\": true, so it may not go into the app")
        }
        check("practices.json", json("practices.json"))
        check("openings.json", json("openings.json"))
        val maps = json("maps.json") as Map<*, *>
        check("maps.json", maps)
        (maps["maps"] as List<*>).forEach { check("maps.json", it) }
        for (file in season) {
            val data: Any? = JsonSlurper().parse(file)
            when (file.name) {
                "scenes.json" -> {
                    val rounds = data as List<*>
                    require(rounds.isNotEmpty())
                    rounds.forEach { check(file.name, (it as Map<*, *>)["scene"]) }
                }
                "places.json" -> require((data as Map<*, *>).isNotEmpty())
                else -> {
                    check(file.name, data)
                    if (file.name == "rooftops.json") {
                        ((data as Map<*, *>)["scenes"] as List<*>).forEach { check(file.name, (it as Map<*, *>)["scene"]) }
                    }
                }
            }
        }
        check("world.json", json("world.json"))
        check("habits.json", json("habits.json"))
        check("example.json", json("example.json"))
        val released = json("released.json") as Map<*, *>
        check("released.json", released)
        (released["scenes"] as List<*>).forEach { check("released.json", (it as Map<*, *>)["scene"]) }
        for (name in listOf("recordings.json", "recorded-answers.json")) {
            for (run in json(name) as List<*>) {
                check(name, run)
                ((run as Map<*, *>)["rounds"] as? List<*>)?.forEach { check(name, it) }
            }
        }
        val rounds = json("scenes.json") as List<*>
        if (rounds.isEmpty()) throw GradleException("scenes.json has no round, so this check read nothing")
        rounds.map { (it as Map<*, *>)["scene"] }.forEach { check("scenes.json, round ${(it as Map<*, *>)["id"]}", it) }

        season.forEach { it.copyTo(assets.file("season/${it.name}").get().asFile, overwrite = true) }
        texts.forEach { it.copyTo(assets.file(it.name).get().asFile, overwrite = true) }
    }
}

val roomSite = providers.gradleProperty("roomSite").getOrElse("").trim().trimEnd('/')

val roomHost: String? = roomSite.takeIf { it.isNotEmpty() }?.let {
    val site = URI(it)
    require(site.scheme == "https" && site.host != null && site.userInfo == null && site.rawPath.isEmpty() &&
        site.rawQuery == null && site.rawFragment == null && (site.port == -1 || site.port in 1..65535)) {
        "roomSite must be an HTTPS origin"
    }
    site.host
}

android {
    namespace = "com.stephensookra.isaidduck"
    compileSdk = 37
    buildFeatures { buildConfig = true }

    defaultConfig {
        applicationId = "com.stephensookra.isaidduck"
        minSdk = 26
        targetSdk = 37
        versionCode = 15
        versionName = "0.1.14"
        buildConfigField("String", "ROOM_SITE", JsonOutput.toJson(roomSite))
        manifestPlaceholders["roomHost"] = roomHost ?: "unused.invalid"
        // The core is built for these three.
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64") }
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // The upload key stays outside this repo. Set these in ~/.gradle/gradle.properties, or in the environment
    // as ORG_GRADLE_PROJECT_duckKeystore and so on. Without them the release build is made, but not signed.
    val keystore = providers.gradleProperty("duckKeystore").orNull
    if (keystore != null) {
        signingConfigs.create("upload") {
            storeFile = file(keystore)
            storePassword = providers.gradleProperty("duckKeystorePassword").get()
            keyAlias = providers.gradleProperty("duckKeyAlias").getOrElse("upload")
            keyPassword = storePassword
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            proguardFile(project(":core").file("duck-core.pro"))
            signingConfig = signingConfigs.findByName("upload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The same tests of the whole loop run on this computer and on a real phone.
    sourceSets {
        named("main") { jniLibs.directories += project(":core").file("jniLibs").path }
        if (roomSite.isEmpty()) {
            named("release") { manifest.srcFile("src/solo/AndroidManifest.xml") }
            named("debug") { manifest.srcFile("src/debugSolo/AndroidManifest.xml") }
        }
        named("test") { kotlin.directories += "src/sharedTest/kotlin" }
        named("test") { resources.directories += rootDir.resolve("../../reader/cases/shared").path }
        named("test") { resources.directories += rootDir.resolve("../../contracts/fixtures").path }
        named("androidTest") {
            kotlin.directories += "src/sharedTest/kotlin"
            kotlin.directories += project(":nearby").file("src/sharedTest/kotlin").path
        }
    }
    testOptions.unitTests.isIncludeAndroidResources = true

    lint {
        warningsAsErrors = true
        // The versions are pinned on purpose.
        disable += setOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable")
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
        allWarningsAsErrors = true
    }
}

val repo: File = rootDir.resolve("../..").canonicalFile

// The build tools test debug only, unless asked. People get release, so test that too.
androidComponents.beforeVariants(androidComponents.selector().withBuildType("release")) {
    it.hostTests[HostTestBuilder.UNIT_TEST_TYPE]?.enable = true
}

androidComponents.onVariants { variant ->
    val copy = tasks.register<CopyShared>("copyShared${variant.name.replaceFirstChar(Char::uppercase)}") {
        season.from(listOf("habits", "rooftops", "scenes", "places").map { repo.resolve("content/made-up/season/$it.json") })
        texts.from(listOf("world", "habits", "scenes", "places", "practices", "maps", "openings").map { repo.resolve("content/made-up/$it.json") })
        texts.from(repo.resolve("content/made-up/example.json"))
        texts.from(repo.resolve("web/src/source/recordings.json"), repo.resolve("web/src/source/recorded-answers.json"))
        texts.from(repo.resolve("web/src/source/released.json"))
        texts.from(repo.resolve("contracts/constants.json"), repo.resolve("NOTICE.md"))
        texts.from(repo.resolve("web/public/fonts/OFL-GoogleSansFlex.txt"), repo.resolve("web/public/fonts/OFL-Nunito.txt"))
    }
    variant.sources.assets?.addGeneratedSourceDirectory(copy, CopyShared::assets)
    val merged = variant.artifacts.get(SingleArtifact.MERGED_MANIFEST)
    val host = roomHost
    val links = tasks.register("check${variant.name.replaceFirstChar(Char::uppercase)}AppLinks") {
        inputs.file(merged)
        doLast {
            // What we may ask about other apps opens nothing in ours.
            val xml = inputs.files.singleFile.readText().replace(Regex("(?s)<queries>.*?</queries>"), "")
            check("android.intent.action.MAIN" in xml)
            if (host == null) {
                check("InviteActivity" !in xml && "android.intent.category.BROWSABLE" !in xml)
            } else {
                check("InviteActivity" in xml && """android:autoVerify="true"""" in xml)
                check("""android:host="$host"""" in xml && """android:path="/play"""" in xml && """android:scheme="https"""" in xml)
            }
        }
    }
    tasks.matching { it.name == "test${variant.name.replaceFirstChar(Char::uppercase)}UnitTest" || it.name == "check" }
        .configureEach { dependsOn(links) }
    if (variant.buildType == "release") {
        val live = roomSite.isNotEmpty()
        val verify = tasks.register("checkReleaseRoomNetwork") {
            inputs.file(merged)
            doLast {
                val xml = inputs.files.singleFile.readText()
                check(("android.permission.INTERNET" in xml) == live) { "Only a live release needs internet access" }
                check("""android:usesCleartextTraffic="false"""" in xml) { "Release must block plain HTTP" }
                check("android:networkSecurityConfig" !in xml && "android.permission.ACCESS_LOCAL_NETWORK" !in xml) {
                    "The local room settings must stay in debug"
                }
            }
        }
        val apks = variant.artifacts.get(SingleArtifact.APK)
        val assets = copy.flatMap { it.assets }
        val bundle = tasks.register("checkReleaseAssets") {
            inputs.dir(apks)
            inputs.dir(assets)
            doLast {
                val apk = apks.get().asFile.listFiles().orEmpty().single { it.extension == "apk" }
                ZipFile(apk).use { zip ->
                    val folder = assets.get().asFile
                    val files = folder.walkTopDown().filter { it.isFile }.toList()
                    check(files.isNotEmpty())
                    for (file in files) {
                        val path = file.relativeTo(folder).invariantSeparatorsPath
                        val entry = checkNotNull(zip.getEntry("assets/$path")) { "Missing $path in release" }
                        val bytes = zip.getInputStream(entry).use { it.readBytes() }
                        check(bytes.isNotEmpty() && bytes.contentEquals(file.readBytes())) { "Changed ${file.name} in release" }
                    }
                }
            }
        }
        tasks.matching { it.name == "testReleaseUnitTest" }.configureEach { dependsOn(verify, bundle) }
        tasks.named("check") { dependsOn(verify) }
    }
}

dependencies {
    implementation(project(":room"))
    implementation(project(":nearby"))
    implementation(project(":core"))
    implementation(variantOf(libs.jna) { artifactType("aar") })
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    implementation(libs.activity.compose)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.compose)
    implementation(libs.zxing.core)
    implementation(libs.serialization.json)
    implementation(libs.okhttp)

    debugImplementation(libs.compose.ui.test.manifest)
    for (kind in listOf("testImplementation", "androidTestImplementation")) {
        kind(platform(libs.compose.bom))
        kind(libs.compose.ui.test)
    }
    testImplementation(libs.robolectric)
    androidTestImplementation(libs.test.runner)
    // Compose asks for an older one, which cannot touch the screen on Android 17.
    androidTestImplementation(libs.test.espresso)
}
