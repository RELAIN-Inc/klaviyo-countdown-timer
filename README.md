# Klaviyo Countdown Timer

A self-hosted countdown timer for emails. Your email contains a normal `<img>` element that points to this app. Each time the image is requested, the app renders an animated GIF with the time left at that moment.

It suits fixed deadlines that are the same for every recipient:

- order by a date for on-time delivery
- change the next subscription delivery before the cutoff
- the end of an early access period
- loyalty points that expire

There is no database, login or tracking. Every setting is part of the image URL.

## Create a timer

1. Deploy the app and open its start page.
2. Set the deadline, time zone, language, colors, font, width and the text to show after the deadline.
3. Check the preview, then select **Copy HTML**.

## Add it to Klaviyo

1. Open your email in the Klaviyo editor and add an **HTML** block.
2. Paste the copied code and save.
3. Send a test email and check the timer in your inbox.

Use an HTML block, not an image block. An image block can store its own copy of the picture, which would freeze the countdown.

The copied code looks like this:

```html
<img src="https://your-domain.example/api/timer.gif?end=2026-12-20T12%3A00%3A00%2B01%3A00&amp;lang=en&amp;width=600" width="600" alt="Countdown to Sunday, December 20, 2026 at 12:00 PM (GMT+1)" style="display:block;max-width:100%;">
```

## Parameters

`GET /api/timer.gif`

| Parameter | Default | Values |
| --- | --- | --- |
| `end` | required | Deadline in ISO 8601 with an offset, such as `2026-12-20T12:00:00+01:00` or `2026-12-20T11:00:00Z`. At most 999 days ahead. Encode `+` as `%2B`. |
| `lang` | `en` | `en` or `de`. Sets the labels. |
| `bg` | `ffffff` | Background color, hex with 3 or 6 digits. |
| `fg` | `111111` | Color of the numbers and the expired text. |
| `accent` | `6b7280` | Color of the labels and separators. |
| `font` | `inter` | `inter` or `montserrat`. |
| `width` | `600` | Width in pixels, 240 to 1200. The height is a quarter of the width. |
| `expired` | empty | Text to show after the deadline, up to 40 characters, Latin script only. If empty, the timer shows 00 everywhere. |

The response is always a valid image:

- Invalid optional values fall back to their default. A width outside the range moves to the nearest limit, and a long expired text is cut.
- If `end` is missing or invalid, the timer shows `--` in every position.
- The `X-Timer-Adjusted` response header names the parameters that were changed.

For sharper text on high density screens, set `width=1200` in the URL and keep `width="600"` on the `<img>` element.

## Good to know

- **Playback:** The GIF counts down for 60 seconds, then stops on its last frame. Opening the email again loads a new image with the current time.
- **Apple Mail:** Apple Mail can show a stored copy when someone opens the email again, or load images before the email is opened. The timer may then show an older time. State the deadline as text in the email too.
- **Outlook on Windows:** Some versions show only the first frame. It has the correct time from when the image was loaded, but does not move.
- **Blocked images:** The alt text states the deadline in words.

## Caching and limits

The CDN keeps each URL for one second (`Vercel-CDN-Cache-Control: public, s-maxage=1`), so the function runs about once per second and region for each timer, however many people open the email. Mail clients and proxies are told not to store the image.

The width, the frame count, the text length and the number of days are limited, so no request can ask for an unusually large image.

## Deploy to Vercel

Import the repository in Vercel. It needs no environment variables or other settings.

Use your production domain in emails. Deployment Protection can require a login for preview URLs, and recipients would then see no image.

## Local development

Requires Node.js 20.9 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the tests |
| `npm run typecheck` | Check the types |
| `npm run build` | Create a production build |
| `npm run samples` | Render the GIFs in `samples/` and print their size and render time |

## Fonts

Inter and Montserrat are included under the SIL Open Font License 1.1. The license texts are in `assets/fonts/`.
