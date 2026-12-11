# Changelog

## 1.1.2
- No change for users. Added tests for the station switches, the stop button and the status sync; GitHub Actions updated.

## 1.1.1
- The "Stop radio" switch now stays on while the radio is stopped and turns off when any station plays, instead of springing back to off. Pressing it stops whatever is playing.

## 1.1.0
- New "Stop radio" button: a switch that stops moOde whichever station is playing, then springs back to off. On by default; turn it off or rename it in the plugin settings.

## 1.0.0
- First stable release, and the first one published to npm automatically from a GitHub release.
- Includes everything from 0.4.x: one accessory "moOde Radio" with one switch per moOde favourite.

## 0.4.3
- Default accessory name is "moOde Radio".

## 0.4.1
- Declare the ConfiguredName characteristic on the station switches (no more warnings in the Homebridge log).

## 0.4.0
- One accessory with one switch per station, instead of one accessory per station. Accessories from older versions are removed at startup.

## 0.3.0
- Removed the refresh switch; favourites are read from moOde when Homebridge starts.

## 0.2.0
- Removed the stop switch and the scheduled rescan. Turning off the playing station's switch stops the music.

## 0.1.0
- First version: switches for moOde favourites.
