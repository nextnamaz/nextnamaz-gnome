# NextNamaz for the GNOME top bar

Your mosque's prayer times in the Ubuntu / GNOME top bar, the same times as
your [NextNamaz](https://www.nextnamaz.com) screen.

- A countdown to the next prayer: **Maghrib in 00:36**
- Click it to see all of today's times
- A reminder 20 minutes before each prayer

<img src="screenshots/menu.png" alt="The top bar shows Maghrib in 00:04; the open menu lists Fajr 06:40, Sunrise 08:40, Dhuhr 12:06, Asr 13:17, Maghrib 15:30 and Isha 17:23" width="360">

The times come from your NextNamaz screen, so whatever the mosque chose there
(Vaktija.eu, Vaktija.ba, Islamiska Förbundet, AlAdhan, a calculation, or its own
fixed times) is what you see. Change it on the screen and the top bar follows
within half an hour.

## Use it

1. **Get a screen link.** Open [nextnamaz.com/s](https://www.nextnamaz.com/s),
   press Start and pick your city and times. The address of the page you land
   on, `https://www.nextnamaz.com/tv/…`, is your screen link. Your mosque's
   NextNamaz TV link works too.

2. **Install** (GNOME 50, for example Ubuntu 26.04):

   ```bash
   git clone https://github.com/nextnamaz/nextnamaz-gnome.git
   cd nextnamaz-gnome
   make install
   ```

   Log out and back in, then turn it on:

   ```bash
   gnome-extensions enable nextnamaz@nextnamaz.com
   ```

3. **Paste the link.** Click **NextNamaz** in the top bar, choose
   **Settings**, paste the link and press the ✓.

   <img src="screenshots/prefs.png" alt="The settings window with a Screen link field" width="420">

The link is the screen's password: anyone who has it can see and change that
screen's settings. Keep it to yourself.

## Update or remove

```bash
cd nextnamaz-gnome && git pull && make install    # update, then log out and in
gnome-extensions uninstall nextnamaz@nextnamaz.com # remove
```

## For developers

`nextnamaz.js` holds the logic (link parsing, countdown, reminders) and is
tested with plain gjs: `make test`. `extension.js` is the top bar, `prefs.js`
the settings window. The extension reads
`GET /api/screens/<id>/times` from the server in the link, every 30 minutes,
and keeps the last answer in `~/.cache/nextnamaz@nextnamaz.com/` for when it
is offline. A link to `http://localhost:3100/tv/<id>` reads a NextNamaz
running on your own computer.

Icons: [Tabler Icons](https://tabler.io/icons), MIT, edited (see
`icons/LICENSE`). Everything else: AGPL-3.0, like NextNamaz.
