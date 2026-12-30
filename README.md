<p align="center">
  <img src="docs/readme/banner.svg" width="100%" alt="Vector: a tilted field of small lights, raised unevenly on six sides.">
</p>

<p align="center">
  <b>A daily protocol you can see.</b><br>
  <sub>Keep a few rules. Each one lights up a form that is shaped by what you do, and grows all year.</sub>
</p>

<br>

## Overview

Vector has one picture: a field of small lights. **How much of it glows is today.** Every rule you keep sends a wave through it, and it is fully lit when the day is done. **Its shape is you.** Six sides stand for Strength, Intellect, Create, Mind, Work and Others, and each one reaches further as you work on it. As your level rises, the light changes colour.

| Screen | What is there |
|---|---|
| **Today** | The form and a short list. One tap logs a rule. |
| **Year** | Drag back through your days and watch the form grow. A light for every day, and lines towards your targets. |
| **Rules** | What you keep, how often, and when to be reminded. |

There is no account and no server. Everything stays on the device, with a backup file you can save or open.

## The rules

- **A tick, an amount or a reading.** Gym is a tick, water adds up, and weight keeps the latest.
- **Daily, weekly or monthly.** Four gym days a week can be any four. Missing the week counts once, not four times.
- **Iron rules** cost integrity and end your run when missed. The rest only dim the day.
- **Room for life.** Yesterday can be logged until noon, and there are two days off a month.

## Reminders

On a phone, Vector sends a morning list, a reminder per rule, a last call for iron rules and a Sunday review. They are planned again after every change, so nothing you have already done will nag. Most can be marked done, or put off for an hour, from the notification itself.

## Install on Android

Every push builds an app you can install: open the latest [android run](https://github.com/kelyonn/vector/actions/workflows/android.yml), download `vector`, and open the APK on your phone.

> [!NOTE]
> Without a signing key in the repository secrets, each build is signed differently and will not install over the last one. Save a backup, uninstall, then install the new build and open the backup.

<details>
<summary>Setting up a signing key</summary>
<br>

Create a keystore whose key has the alias `vector`, then add two repository secrets: `ANDROID_KEYSTORE_BASE64` (the file in base64) and `ANDROID_KEYSTORE_PASSWORD`. Keep a copy of the keystore somewhere safe.

</details>

## Develop

```bash
npm install
npm run dev                  # http://localhost:5173
npm test                     # in UTC, India and US Pacific time
npm run sync:android         # build, then copy into the Android project
```

React, TypeScript and Vite, with Zustand for state and Capacitor for the phone.

```
src/
  core/   the rules, scores, levels and reminders, as plain functions of a daily log
  app/    saving, notifications and files
  ui/     the three screens and the field of lights
```

Only the log is saved. Scores, runs and levels are worked out from it, so there is no midnight job to miss, and undoing a tap undoes everything it caused.
