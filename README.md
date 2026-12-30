<p align="center">
  <img src="docs/readme/banner.png" width="100%" alt="Vector: every day casts a piece of metal.">
</p>

<p align="center">
  <b>A daily habit app where each day becomes an object.</b><br>
  <sub>Every habit is a bead of liquid chrome. Tap it and it flies into the body. By night you have cast that day's piece of metal.</sub>
</p>

## The app

| Screen | What it does |
| --- | --- |
| **Today** | Tap a habit to log it. Some take several taps, such as water. |
| **Year** | A bead for each month, sized by how much you kept, and your runs. |
| **Post** | The day as a story card, on colour or on your own photo. |
| **Widgets** | Two Android home screen widgets. Tap a row to log without opening the app. |
| **Yours** | Colour, metal, up to eight habits, a daily reminder, backups and sync. |

A day counts towards a run when at least 80% of it is done.

## Your data

There is no account and no server. Everything lives on the device.

- **Backup:** export and import one JSON file.
- **Sync:** optional, through a private GitHub Gist with a token scoped to `gist` only.
- **Setup file:** load your own habits without putting them in the code. Importing one leaves your history alone.

```json
{
  "habits": [
    { "name": "Read" },
    { "name": "Water", "step": 0.25, "goal": 2, "unit": "L" }
  ]
}
```

Coming from Vector 2, your daily rules become habits and your history comes across on first launch. Tasks, goals, templates, the focus timer, attributes and achievements are gone. The old data is left on the device, untouched.

## Run it

```bash
npm install
npm run dev
```

```bash
npm test
```

On Android (Android Studio, JDK 21):

```bash
npm run sync:android
```

```bash
npm run open:android
```

Every push also builds a debug APK, attached to the run under Actions.

Widgets and reminders need the Android app. There are no lock screen widgets.

Built with React, TypeScript, WebGL, Zustand and Capacitor.
