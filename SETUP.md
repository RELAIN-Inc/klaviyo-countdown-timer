# Set up your countdown timer

You do not need any technical knowledge. Follow the steps in order.

**About costs:** Vercel, the service that runs your timer, requires its paid Pro plan for business use. The free Hobby plan is for personal, non-commercial use only, as stated in the [Vercel Terms of Service](https://vercel.com/legal/terms). Check the current price on [vercel.com/pricing](https://vercel.com/pricing) before you start.

## Steps

1. Create a free account on [github.com](https://github.com/signup).
2. Create an account on [vercel.com](https://vercel.com/signup) with **Continue with GitHub**.
3. Select this button:

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FRELAIN-Inc%2Fklaviyo-countdown-timer&project-name=klaviyo-countdown-timer&repository-name=klaviyo-countdown-timer&env=ADMIN_PASSWORD&envDescription=Choose%20a%20password%20with%20at%20least%2012%20characters.%20You%20need%20it%20to%20log%20in%20to%20your%20timer%20app.&envLink=https%3A%2F%2Fgithub.com%2FRELAIN-Inc%2Fklaviyo-countdown-timer%2Fblob%2Fmain%2FSETUP.md&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

4. Enter a password with at least 12 characters in the field **ADMIN_PASSWORD**.
5. Save the password in your password manager.
6. Next to **Blob Store**, select **Add**. Leave **Private** selected and select **Create Blob Store**. This is the storage for designs and timers, and its access has to stay private. The app can only be deployed after this step. Leave **Automatic Code Reviews** switched off. It costs extra and the timer does not need it. Select **Deploy**.
7. Wait until Vercel shows that your project is ready.
8. In your Vercel project, copy the address listed under **Domains**.
9. Open that address with `/setup` at the end, for example `https://your-project.vercel.app/setup`.
10. Log in with your password.
11. Check that every item on the page is green. If one is red, see the list below.
12. Open **Designs and timers**.
13. Create your first design with the colors and fonts of your brand.
14. Create your first timer in this design.
15. Save the timer, then select **Copy HTML** on its page.
16. In Klaviyo, add an **HTML** block to your email.
17. Paste the code into the block as plain text.
18. Send a test email to yourself.
19. Open the test email and check that the timer counts down.

## Change a timer later

Open the timer under **Designs and timers**, change it and select **Save changes**. Emails that contain the timer show the change within seconds, the next time someone opens them. This works for the deadline and for the look.

- You do not have to paste the code again. The app tells you in the few cases where you do, for example after a change of the size or the background.
- A change applies to this one timer only. To get a second, independent timer, select **Duplicate**.
- Changes to a design apply to new timers only.

## Change your password

1. Open **Settings**.
2. Enter your current password.
3. Enter the new password twice. Use at least 12 characters.
4. Select **Change password**. All other devices are logged out.

`ADMIN_PASSWORD` from Vercel keeps working as an emergency access in case you forget your own password. Keep it in your password manager. If you change it in Vercel and redeploy, everyone is logged out, but your own password stays valid.

## If something does not work

Open `/setup` first. Each red item has a code that you find in this list. After you change a setting in Vercel, open **Deployments**, select the menu next to the latest deployment and choose **Redeploy**.

| Code or problem | Solution |
| --- | --- |
| `PASSWORD_MISSING` | In Vercel, open your project, go to **Settings**, then **Environment Variables**. Add `ADMIN_PASSWORD` with a long password and redeploy. |
| `PASSWORD_TOO_SHORT` | Change `ADMIN_PASSWORD` in the same place to at least 12 characters and redeploy. |
| `STORAGE_MISSING` | In Vercel, open your project, go to **Storage** and create a **Blob** store with private access. Connect it to your project and redeploy. |
| `STORAGE_UNREACHABLE` | In Vercel, open **Storage** and check that the store is private and connected to your project. A store with public access does not work. Then redeploy. |
| `DOMAIN_PREVIEW` | You opened a preview address. Use the address listed under **Domains** in your Vercel project. |
| `DOMAIN_LOCAL` | The app runs on your own computer. Recipients can only load timers from your published site. |
| `TEST_GIF_FAILED` | In Vercel, go to **Settings**, then **Deployment Protection**, and make sure that your public address does not require a login. If that is already the case, log in to the app again and reload `/setup`. |
| `PASSWORD_OWN_NOT_SET` | This is not an error. You can set your own password, see below. |
| You forgot your password | Log in with `ADMIN_PASSWORD`. If you do not have it either, set a new value for it in Vercel and redeploy. |
| The login says there were too many attempts | Wait 10 minutes and try again. |
| The email shows code instead of a timer | You pasted the code into a text block. Use an HTML block. |
| The email shows no image, only the text "Countdown timer" | The timer was deleted or never saved, or the code was changed or cut off. Copy the code of a saved timer and replace the whole block. |
| The timer shows `--` | The storage did not answer. Open the email again later. If it stays that way, check the storage on `/setup`. |
| A change does not appear in Klaviyo | Look at the code in your HTML block. If the image address does not contain `timer.gif?t=`, it belongs to a timer that was never saved, and emails do not show it. Save the timer, copy its code and replace the block once. |
| The timer shows an old time in Apple Mail | Apple Mail can show a stored copy. Also write the deadline as text in your email. |
| The timer has a colored box around it in dark mode | Open the timer, turn on **Transparent background**, save it and paste its code again. |
| The numbers disappear in dark mode | Choose lighter colors, or select one of the card layouts under **Frame**. |
| The timer does not move in Outlook | Some versions of Outlook on Windows show only the first picture of an animation. |
| Your own font does not appear | Check that the address starts with `https://`, opens without a login and leads to a `.ttf`, `.otf` or `.woff` file of up to 2 MB. |
