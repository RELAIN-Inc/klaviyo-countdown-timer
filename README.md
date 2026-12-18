# Klaviyo Countdown Timer

A self-hosted countdown timer for emails. Your email contains a normal image that points to this app. Each time the image is requested, the app renders an animated GIF with the time left at that moment.

It suits fixed deadlines that are the same for every recipient:

- order by a date for on-time delivery
- change the next subscription delivery before the cutoff
- the end of an early access period
- loyalty points that expire

You can match the timer to a brand, save designs and timers, and change a timer after the email was sent. There is no database and no tracking.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FRELAIN-Inc%2Fklaviyo-countdown-timer&project-name=klaviyo-countdown-timer&repository-name=klaviyo-countdown-timer&env=ADMIN_PASSWORD&envDescription=Choose%20a%20password%20with%20at%20least%2012%20characters.%20You%20need%20it%20to%20log%20in%20to%20your%20timer%20app.&envLink=https%3A%2F%2Fgithub.com%2FRELAIN-Inc%2Fklaviyo-countdown-timer%2Fblob%2Fmain%2FSETUP.md&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

The button is **available once the repository is public**. [SETUP.md](SETUP.md) explains every step without technical terms.

## Use it

- **Designs and timers:** Save the look of a brand as a design, then create timers from it. A timer keeps its own complete copy of the look, so it is independent of other timers, and later changes to the design apply to new timers only.
- **New timer:** Choose a design, then set the deadline and save the timer to get its code. **Change design** switches the look later, for this timer only. The deadline, name, labels, text and link stay.
- **Settings:** Change the password of the app.
- **Setup:** `/setup` shows what is ready and what is missing.

Designs, timers and your own password need storage. Without it, the app hides them and only shows a preview. Emails can only show saved timers, so connect storage before you use the app.

### Add a timer to Klaviyo

1. Select **Copy HTML**.
2. In Klaviyo, add an **HTML** block to your email and paste the code as plain text.
3. Send a test email and check the timer in your inbox.

Use an HTML block, not an image block. An image block can store its own copy of the picture, which would freeze the countdown.

### Change a timer after sending

The image address of a saved timer contains only its random ID, such as `/api/timer.gif?t=ID`, and never changes. Every change to the deadline or the look shows within seconds after you save, also in emails that were already sent. Nobody has to paste the code again, with one exception: the size, the background color and the link are part of the HTML. The app says so when you change them.

Archived timers keep working. A deleted timer no longer shows an image. If the storage does not answer, the app uses the last version it knows, or shows `--` if it knows none. Addresses from earlier versions of the app can contain settings next to the ID. They keep working and follow the saved timer in the same way. An address without an ID does not show an image in emails.

## Parameters

`GET /api/timer.gif?t=ID` is public, because email clients cannot log in. It only shows saved timers and returns 404 for an ID that does not exist. All other parameters need a login and serve the previews in the app. Without a login, the response is 404. Only `npm run dev` on your own computer accepts them without a login. All other pages need the password.

| Parameter | Default | Values |
| --- | --- | --- |
| `end` | required without `t` | Deadline in ISO 8601 with an offset, such as `2026-12-20T12:00:00+01:00`. At most 999 days ahead. Encode `+` as `%2B`. |
| `expired` | empty | Text after the deadline, up to 40 characters. If empty, the timer shows 00 everywhere. |
| `units` | `dhms` | Any of `d`, `h`, `m` and `s`. A hidden unit counts toward the next smaller one, so 1 day becomes 24 hours. |
| `labels` | `1` | `1` shows the labels, `0` hides them. |
| `lang` | `en` | `en` or `de` |
| `labeldays`, `labelhours`, `labelminutes`, `labelseconds` | empty | Your own labels, up to 20 characters each |
| `layout` | `plain` | `plain` for no frame, `card` for one card, `cards` for one card per unit |
| `sep` | `colon` | `colon` or `none` |
| `radius` | `12` | Corner radius of cards, 0 to 100 |
| `border` | `0` | Border width of cards, 0 to 20 |
| `gap` | `16` | Space between units, 0 to 80 |
| `padding` | `16` | Inner spacing, 0 to 80 |
| `outer` | `0` | Space between the timer and the edge of the image, 0 to 100. The width stays the same, so the timer gets smaller. |
| `bg` | `ffffff` | Image background, as a hex color with 3 or 6 digits |
| `transparent` | `0` | `1` removes the background. Only cards, numbers, labels and separators stay visible. |
| `edges` | `sharp` | Edges on a transparent background. `smooth` blends them into `emailbg`. |
| `emailbg` | `ffffff` | Color of the email behind the timer, used for smooth edges only |
| `cardcolor`, `bordercolor` | `f3f4f6`, `d1d5db` | Card and border colors |
| `digitcolor`, `labelcolor`, `sepcolor` | `111111`, `6b7280`, `6b7280` | Colors of numbers, labels and separators |
| `font`, `labelfont` | `inter` | `inter`, `montserrat`, `roboto`, `open-sans`, `lato`, `poppins`, `lora`, `oswald`, `dm-sans`, `bebas-neue` or `custom` |
| `weight`, `labelweight` | `700`, `600` | `400`, `500`, `600`, `700` or `900`. If a font lacks a weight, the closest one is used. |
| `fonturl` | empty | Address of your own font file, see below |
| `digitsize`, `labelsize` | automatic | 10 to 200 and 8 to 60. Sizes shrink if they do not fit the width. |
| `width` | `600` | Display width in pixels, 240 to 1200 |
| `scale` | `2` | `2` renders at double resolution, so the image is sharp on modern screens. `1` makes the file about half as large. Images are never wider than 1200 pixels. |
| `t` | empty | ID of a saved timer. Its saved settings replace all other parameters. |

Sizes are in display pixels, so they do not change with `scale`. Text is limited to Latin script.

Invalid values never cause an error. They fall back to their default or the nearest limit, and the `X-Timer-Adjusted` response header names them. If `end` is missing or invalid, the timer shows `--` in every position.

### Your own font

Set `fonturl` to a public https address of a `.ttf`, `.otf` or `.woff` file of up to 2 MB. The license of your font must allow rendering on a server. If the file does not load within 3 seconds or cannot be used, the timer uses Inter. The app does not connect to private or internal addresses.

## Good to know

- **Playback:** The GIF counts down for 60 seconds, then stops on its last frame. Opening the email again loads a new image with the current time.
- **Dark mode:** Some apps, such as Gmail on iPhone, change the colors of an email but not its images. With a transparent background, which new designs use, the new color also shows around the timer. Numbers without a card need a color that is visible on light and dark backgrounds.
- **Edges:** A GIF pixel is either transparent or not, so edges cannot be half transparent. Sharp edges look clean on every color. Smooth edges look slightly softer on one known color, but get a light outline in dark mode. `samples/transparent-on-backgrounds.png` shows both.
- **Updates:** Timers and designs from earlier versions keep their look. Their outer spacing is 0 and their background is not transparent until you change it.
- **Apple Mail:** Apple Mail can show a stored copy when someone opens the email again, or load images before the email is opened. The timer may then show an older time. State the deadline as text in the email too.
- **Outlook on Windows:** Some versions show only the first frame. It has the correct time from when the image was loaded, but does not move.
- **Blocked images:** The alt text only says that there is a countdown timer, because it would not follow a changed deadline. State the deadline as text in the email too.

## Caching and limits

The CDN keeps the address of each saved timer for one second (`Vercel-CDN-Cache-Control: public, s-maxage=1`), so the function runs about once per second and region for each timer, however many people open the email. Mail clients and proxies are told not to store the image. Previews are never kept in the CDN, because they need a login. Saved timers stay in the memory of the function for 2 seconds and are then read from the storage without its cache.

Every size, the frame count and all text lengths are limited, so no request can ask for an unusually large image.

## Settings

| Variable | Purpose |
| --- | --- |
| `ADMIN_PASSWORD` | Password for the app, at least 12 characters. Also works as an emergency access if you set your own password in the app. Changing it logs everyone out. |
| `BLOB_READ_WRITE_TOKEN` | Turns on Vercel Blob storage. Use a store with private access. |
| `BLOB_STORE_ID` | Does the same for stores that Vercel connects without a token. Vercel sets it for you. |

### Your own password

Under **Settings** you can replace the daily use of `ADMIN_PASSWORD` with your own password. The app stores only a salted scrypt hash in the connected storage. A new password ends all other sessions. `ADMIN_PASSWORD` is still required and stays valid.

## Local development

Requires Node.js 20.9 or later.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `ADMIN_PASSWORD` in `.env.local`, then open http://localhost:3000 in Chrome or Firefox. Safari does not keep the secure login cookie on a local address. Designs and timers are saved in `.data/`, which is not part of the repository.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the tests |
| `npm run typecheck` | Check the types |
| `npm run build` | Create a production build |
| `npm run samples` | Render the GIFs in `samples/` and measure file sizes and render times |

## Fonts

The included fonts are licensed under the SIL Open Font License 1.1. The license texts are in `assets/fonts/`.

## License

Klaviyo Countdown Timer is licensed under the Elastic License 2.0. Any brand may use it, modify it and run it in its own account free of charge, including for commercial purposes.

You may not offer it to third parties as a hosted or managed service. License and copyright notices must stay in place.

This section is only a summary. The [LICENSE](LICENSE) file contains the full terms and is what applies.
