# Google Apps Script email setup

1. In the Google account that should send MPH mail, create a project at [script.google.com](https://script.google.com).
2. Replace the starter code with `Code.gs` from this folder.
3. In **Project Settings → Script Properties**, add `EMAIL_RELAY_SECRET`. Use a long random value (at least 32 characters).
4. Choose **Deploy → New deployment → Web app**. Set **Execute as** to your Google account, and **Who has access** to **Anyone**. The script checks the shared secret before sending.
5. Authorize the script when Google asks for permission to send email.
6. Copy the web app URL ending in `/exec`.
7. In the app host's environment settings, set:
   - `GOOGLE_APPS_SCRIPT_URL` to that `/exec` URL.
   - `GOOGLE_APPS_SCRIPT_SECRET` to the exact same value as `EMAIL_RELAY_SECRET`.
   - `EMAIL_TEST_RECIPIENT` to an inbox you can check (optional; defaults to the first booking recipient).
8. Redeploy the app, then use **Test Email Setup** in the admin panel.

Booking notices always go to the three addresses listed in `Code.gs`. Daily summaries use the recipients configured by the app. If you change the script after deploying, create a new version and update the deployment to use it.

Keep both secret values private. If the value is exposed, replace it in Apps Script and the app host settings, then redeploy both.
