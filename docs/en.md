# Suunto / COROS

Workouts, sleep and activity from your Suunto and COROS sports watches in Gladys.

The integration reads your Suunto account, your COROS account, or both, from the manufacturer's cloud. Each account becomes a Gladys device with your last workout, your 7-day totals and your daily data. Chart them, start a scene on every new workout, or show a summary on the dashboard.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Suunto / COROS** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration. Fill in only the brand you use.

### Suunto

Suunto goes through its official API, the **Suunto Cloud API**, which needs an application of your own:

1. Create an account on the [Suunto API Zone](https://apizone.suunto.com/how-to-start), subscribe to the **Developer API** and create an application (name, client secret, redirect URI).
2. In Gladys, fill in the **client id**, the **client secret** and the **subscription key** (API Zone profile → subscriptions), then **save**.
3. Click **Connect** next to "Suunto account" and sign in with your Suunto app account.
4. If Suunto refuses the redirect URI, click **Test the connection**: the message shows the exact URI to register in your API Zone application. Register it, then click **Connect** again.

The Developer API limits the number of calls per week. The integration therefore reads Suunto workouts at most every 2 hours and the daily data (steps, sleep, resources) at most every 6 hours.

### COROS

COROS has no public API for individuals: the integration signs in to the **Training Hub** with your COROS e-mail and password, like the training.coros.com website.

1. Fill in your COROS **e-mail** and **password**.
2. Pick the **region** of your account (Europe, Americas and rest of the world, China). A session from one region is refused by the others.
3. Save.

COROS allows one Training Hub session per account: signing in to the Training Hub website ends the integration's session, which signs in again on its own at the next refresh (and signs you out of the website). The COROS mobile app is not affected. If COROS refuses the password, the integration does not send it again until the configuration changes, so your account is not locked out.

### Refresh interval

How often the accounts are read, in seconds: one hour by default, 15 minutes at least. The **Test the connection** button syncs right away and summarizes each account.

## Devices

Each connected account shows up in the **Discovery** tab as "Suunto (your user name)" or "COROS (your nickname)". Add it to keep its history.

| Feature                                                                                 | Suunto | COROS |
| --------------------------------------------------------------------------------------- | :----: | :---: |
| Last workout: sport, distance (km), duration (min), calories (kcal), average heart rate |   ✔    |   ✔   |
| Last 7 days: number of workouts, distance (km), training time (h)                       |   ✔    |   ✔   |
| Steps and active calories today                                                         |   ✔    |       |
| Sleep last night (h) and sleep quality (%)                                              |   ✔    |       |
| Resources (body energy, %)                                                              |   ✔    |       |
| Overnight HRV (ms): last night and average of the last 7 nights                         |        |   ✔   |

A value the cloud does not provide (a watch that does not measure HRV, data outside your Suunto subscription) simply stays empty.

## Scenes and dashboards

### Triggers

- **New workout**: a workout recorded on the watch reached the cloud. Filters: the watch account and the sports (running, trail, cycling, swimming…). Scene variables: brand, sport, workout name, distance (km), duration (min), calories, average heart rate, start time. Only workouts less than 7 days old are announced; the very first sync learns the history without announcing anything.
- **Account disconnected**: Suunto or COROS refused the sign-in (authorization revoked, password changed). Filters: the brand and the watch account. Variables: brand and reason. Fired once, until the connection works again.

Example: "When a new running workout arrives, send me a message: well done for those {{triggerEvent.data.distance_km}} km!".

### Actions

- **Synchronize the watch data**: reads Suunto or COROS right away (one account, or all of them when the field is empty). Outputs: number of new workouts, sport and distance of the last workout.
- **Get the last workout**: the last workout of an account and its 7-day totals, for the next actions of the scene (sport, name, distance, duration, calories, heart rate, start time, workouts and distance over 7 days, and "workout found").

### Widget

**Training summary**: pick a watch account (the first one by default). The widget shows the 7-day distance and number of workouts, the steps and sleep (Suunto) or the training time and HRV (COROS), the last 5 workouts, the connection state and the time of the last sync, with a **Sync now** button.

## Privacy

The Suunto tokens and the COROS session stay in your Gladys (integration configuration and `/data` volume). The COROS password only goes to COROS, hashed the way the Training Hub website does. The integration only talks to the Suunto and COROS servers.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-suunto-coros/issues).
