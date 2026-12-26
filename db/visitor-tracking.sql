-- Adds the raw fields the site logs. Run once, as the database owner, BEFORE deploying the code
-- that uses them. Existing rows keep their data and get NULL in every new column. The site's
-- insert-only login already covers new columns, so its permissions don't change.
--
-- Rows with event = 'activity' are reports from the page script, not page views. Match one to
-- its page view by ip, user_agent and path: it belongs to the latest view before it.

ALTER TABLE public.visitors
    ADD COLUMN event      text,    -- load (full page load) | nav (click within the site) | activity
    ADD COLUMN is_owner   boolean, -- browser opened the /api/owner link
    ADD COLUMN country    text,    -- two-letter code, from Vercel
    ADD COLUMN referrer   text,    -- Referer header as sent
    ADD COLUMN headers    jsonb,   -- other request headers that help tell browsers from bots
    -- Only on activity rows:
    ADD COLUMN interacted boolean, -- scrolled, tapped, clicked or typed
    ADD COLUMN visible_ms integer, -- how long the page has been on screen so far
    ADD COLUMN webdriver  boolean; -- navigator.webdriver, set by automated browsers
