# flags.client-id.summary

OAuth client ID (also called consumer key) of your custom connected app.

# flags.set-default-dev-hub.summary

Set the authenticated org as the default Dev Hub.

# flags.set-default.summary

Set the authenticated org as the default that all org-related commands run against.

# flags.alias.summary

Alias for the org.

# flags.instance-url.summary

URL of the instance that the org lives on.

# flags.instance-url.description

If you specify an --instance-url value, this value overrides the sfdcLoginUrl value in your sfdx-project.json file.

To specify a My Domain URL, use the format "https://<MyDomainName>.my.salesforce.com".

To specify a sandbox, set --instance-url to "https://<MyDomainName>--<SandboxName>.sandbox.my.salesforce.com".

# authorizeCommandSuccess

Successfully authorized %s with org ID %s

# warnAuth

Logging in to a business or production org is not recommended on a demo or shared machine. Please run "%s org:logout --target-org <your username> --no-prompt" when finished using this org, which is similar to logging out of the org in the browser.

Do you want to authorize this org for use with the Salesforce CLI?

# flags.no-prompt.summary

Don't prompt for confirmation.

# clientSecretStdin

OAuth client secret of personal connected app? Press Enter if it's not required.

# lightningInstanceUrl

Invalid instance URL. It should NOT be a lightning domain.

# accessTokenStdin

Access token of user to use for authentication

# noPrompt

do not prompt for confirmation

# flags.dpop.summary

Bind the org's access token to a DPoP key on this computer.

# flags.dpop.description

DPoP (RFC 9449) is off by default. With --dpop, the org can issue a DPoP-bound token, which can't be used without the private key stored in this computer's OS keychain. A stolen copy of the token is then useless on its own. The org decides whether the token it returns is DPoP-bound or a standard bearer token.

DPoP-bound sessions don't work yet with commands that use the Streaming API (such as "sf apex tail log" and async "sf apex run test"), with tools that send the access token themselves, or with exporting an SFDX auth URL.

# dpopRequiredForLogin.actions

- The app requires DPoP. Run this command again with "--dpop".

# dpopAuthConfiguration.actions

- Run this command again with "--no-dpop".

# dpopTokenIssued

The org issued a DPoP-bound access token.

# dpopTokenNotIssued

The org returned a bearer token, so this session isn't DPoP-bound. The org's app might not support DPoP.
