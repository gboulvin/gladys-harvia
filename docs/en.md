# Harvia

Control your Harvia saunas (Xenio WiFi controllers) from Gladys through the MyHarvia cloud.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Harvia** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab and enter the e-mail and the password of your MyHarvia account (the one of the MyHarvia mobile app). Optionally set the refresh interval (60 seconds minimum). Click **Test the connection**, then save. The integration only talks to the MyHarvia cloud: your sauna must be connected to the internet, and no local connection is available.

## Usage

Open **Devices → Discovery**: each sauna of your account appears with its on/off switch, light, cabin temperature, target temperature (40–110 °C), a "target temperature reached" sensor and a door sensor. Add it to your dashboards and scenes. The values are refreshed at the chosen interval; a command is sent to the cloud right away.

## Scenes and dashboards

- **Triggers**: _Sauna started_, _Sauna ready_ (target temperature reached) and _Sauna stopped_, with a sauna filter and the variables `temperature` and `target_temperature`.
- **Actions**: _Start a sauna_ (optional target temperature and duration) and _Stop a sauna_.
- **Widget**: _Saunas_ shows the cabin temperature and the state of each sauna, with a start/stop button.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/gboulvin/gladys-harvia/issues). This integration is unofficial and not affiliated with Harvia.
