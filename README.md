![snowdrift](docs/banner.svg)

# snowdrift

A Claude Code mod that lets it snow all year round, in the Code tab of the desktop app and in the terminal. In the desktop app the snow settles on the prompt box, and you can drag along it to roll a snowball, throw it, push other snowballs away, or stack two or three into a snowman and knock it over. While the mod is installed, the app no longer keeps your last message at the top as you scroll, because that would hide the snowballs.

## Install

In the desktop app: **+** > **Plugins** > **Add marketplace**, enter `Alex-Fuh/Snowdrift`, then add the plugin.

In a terminal:

```
claude plugin install snowdrift --marketplace Alex-Fuh/Snowdrift
```

## Commands

| Command | Effect |
| --- | --- |
| `/snow` | Turn the snow on or off (also `on`, `off`) |
| `/snow light`, `normal`, `heavy`, `blizzard` | Pick a preset |
| `/snow more`, `less` | Change the amount |
| `/snow amount`, `speed`, `size` `0-100` | Set a value |
| `/snow height` `0-100` | Set how high the settled snow gets |
| `/snow wind` `-100-100` | Set the wind, negative blows left |
| `/snow fps` `30\|60` | Set the frames per second of the flakes in the desktop app, 30 by default. 60 is a bit smoother, but takes more power |
| `/snow settle`, `interaction` `on\|off` | Switch settling or snowballs |
| `/snow pause` `on\|off` | Hold still while you use another window, off by default |
| `/snow clear` | Remove the settled snow |
| `/snow settings` | Open the settings panel |
| `/snow defaults` | Restore the default settings |
| `/snow status`, `help` | Show the settings or all commands |
