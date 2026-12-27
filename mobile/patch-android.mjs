// Menyesuaikan proyek hasil `cap add android`: plugin printer, izin, ikon, nomor versi.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const edit = (file, from, to) => {
  const s = readFileSync(file, 'utf8');
  if (!s.match(from)) throw new Error(`Pola ${from} tidak ada di ${file}`);
  writeFileSync(file, s.replace(from, to));
};
const main = 'android/app/src/main';
const java = `${main}/java/id/kasirku/app`;
copyFileSync('native/PrinterPlugin.java', `${java}/PrinterPlugin.java`);
writeFileSync(`${java}/MainActivity.java`, `package id.kasirku.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PrinterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`);
edit(`${main}/AndroidManifest.xml`, '</manifest>', `    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
</manifest>`);
mkdirSync(`${main}/res/drawable-nodpi`, { recursive: true });
copyFileSync('../backend/static/icons/maskable-512.png', `${main}/res/drawable-nodpi/kasirku.png`);
edit(`${main}/AndroidManifest.xml`, /android:icon="[^"]*"/, 'android:icon="@drawable/kasirku"');
edit(`${main}/AndroidManifest.xml`, /android:roundIcon="[^"]*"/, 'android:roundIcon="@drawable/kasirku"');
const n = process.env.GITHUB_RUN_NUMBER || '1';
edit('android/app/build.gradle', /versionCode \d+/, `versionCode ${n}`);
edit('android/app/build.gradle', /versionName "[^"]*"/, `versionName "1.0.${n}"`);
