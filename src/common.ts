/*
 * Copyright 2026, Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  type AuthFields as CoreAuthFields,
  Logger,
  SfdcUrl,
  SfProject,
  Messages,
  SfError,
  Global,
  Mode,
} from '@salesforce/core';
import { getString, isObject } from '@salesforce/ts-types';
import { prompts, StandardColors } from '@salesforce/sf-plugins-core';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('@salesforce/plugin-auth', 'messages');
const secretsMessages = Messages.loadMessages('@salesforce/plugin-auth', 'secrets-redacted');

const resolveLoginUrl = async (instanceUrl?: string): Promise<string> => {
  const logger = await Logger.child('Common', { tag: 'resolveLoginUrl' });
  const loginUrl = instanceUrl ?? (await getLoginUrl(logger));
  throwIfLightning(loginUrl);
  logger.debug(`loginUrl: ${loginUrl}`);
  return loginUrl;
};

/** try to get url from project if there is one, otherwise use the default production URL  */
const getLoginUrl = async (logger: Logger): Promise<string> => {
  try {
    const project = await SfProject.resolve();
    const projectJson = await project.resolveProjectConfig();
    const projectLoginUrl = getString(projectJson, 'sfdcLoginUrl');
    return projectLoginUrl ? new URL(projectLoginUrl).href : SfdcUrl.PRODUCTION;
  } catch (err) {
    const message: string = (isObject(err) ? Reflect.get(err, 'message') ?? err : err) as string;
    logger.debug(`error occurred while trying to determine loginUrl: ${message}`);
    return SfdcUrl.PRODUCTION;
  }
};
const throwIfLightning = (urlString: string): void => {
  const url = new SfdcUrl(urlString);
  if (url.isLightningDomain() || (url.isInternalUrl() && url.origin.includes('.lightning.'))) {
    throw new SfError(messages.getMessage('lightningInstanceUrl'), 'LightningDomain', [
      messages.getMessage('flags.instance-url.description'),
    ]);
  }
};

const shouldExitCommand = async (noPrompt?: boolean): Promise<boolean> =>
  Boolean(noPrompt) || Global.getEnvironmentMode() !== Mode.DEMO
    ? false
    : !(await prompts.confirm({ message: StandardColors.info(messages.getMessage('warnAuth', ['sf'])), ms: 60_000 }));

// Core's AuthFields without dpopNonce, which only works for this session and is never output. Keep the name and the
// JSDoc below identical to core's: the generated command schemas use both, and the CLI's schema compare treats a
// renamed definition or a changed description as a breaking change.
/** Fields for authorization, org, and local information. */
export type AuthFields = Omit<CoreAuthFields, 'dpopNonce'>;

type ClientApps = NonNullable<CoreAuthFields['clientApps']>;

/**
 * Linked client apps with their tokens redacted and their client secret removed. The real values stay in the auth
 * file, where core reads them through `Connection.create({ clientApp })`. The shape matches core's type so the
 * command schemas don't change. Malformed entries are dropped so one bad auth file can't break the command.
 *
 * No CLI command uses client app tokens, so by design no command shows them. Core keeps them in the auth file for
 * programmatic use through `Connection.create({ clientApp })`. Don't add a way to print them (for example, to
 * `org auth show-access-token`). See W-25065965.
 */
const redactClientApps = (clientApps: ClientApps): ClientApps => {
  const redacted = secretsMessages.getMessage('redacted.clientAppToken');
  return Object.fromEntries(
    Object.entries(clientApps)
      .filter(([, app]) => isObject(app))
      .map(([name, app]) => [
        name,
        { clientId: app.clientId, oauthFlow: app.oauthFlow, accessToken: redacted, refreshToken: redacted },
      ])
  );
};

const redactAuthFields = (fields: CoreAuthFields): AuthFields => {
  const redactedAccessToken = secretsMessages.getMessage('redacted.accessToken');
  // The DPoP nonce only works with this session, so leave it out of the output entirely.
  const { dpopNonce: _dpopNonce, ...rest } = fields;
  return {
    ...rest,
    accessToken: fields.accessToken ? redactedAccessToken : undefined,
    refreshToken: undefined,
    clientSecret: undefined,
    password: undefined,
    ...(fields.clientApps ? { clientApps: redactClientApps(fields.clientApps) } : {}),
  };
};

/** The output methods of an `SfCommand` that `reportDpopTokenType` uses. */
type DpopReporter = {
  log: (message: string) => void;
  warn: (message: string) => unknown;
};

/**
 * Tells the user whether a login that requested DPoP got a DPoP-bound token. The org decides the token type, so a
 * DPoP request can still produce a bearer token. Prints nothing when DPoP wasn't requested.
 *
 * @param reporter The command whose `log` and `warn` methods print the result.
 * @param requested Whether the login requested DPoP.
 * @param tokenType The token type of the resulting authorization.
 * @returns Nothing.
 * @throws Never.
 */
const reportDpopTokenType = (reporter: DpopReporter, requested: boolean, tokenType?: AuthFields['tokenType']): void => {
  if (!requested) return;
  if (tokenType === 'DPoP') {
    reporter.log(messages.getMessage('dpopTokenIssued'));
  } else {
    reporter.warn(messages.getMessage('dpopTokenNotIssued'));
  }
};

/** Login errors from core whose flag-neutral actions are replaced, mapped to the message key of the replacement. */
const dpopActionKeys: Record<string, string> = {
  DpopRequiredForLoginError: 'dpopRequiredForLogin.actions',
  DpopAuthConfigurationError: 'dpopAuthConfiguration.actions',
};

/**
 * Replaces core's flag-neutral advice on a DPoP login error with advice that names the `--dpop` or `--no-dpop` flag.
 * Handles `DpopRequiredForLoginError` (the app requires DPoP) and `DpopAuthConfigurationError` (a DPoP key couldn't be
 * created).
 *
 * @param err The error thrown by the login flow. Its `actions` are changed in place when it's one of the handled
 * errors.
 * @returns `true` if `err` is one of the handled errors, otherwise `false`.
 * @throws Never.
 */
const setDpopActions = (err: Error & { actions?: string[] }): boolean => {
  const key = dpopActionKeys[err.name];
  if (!key) return false;
  err.actions = messages.getMessages(key);
  return true;
};

export default {
  shouldExitCommand,
  resolveLoginUrl,
  redactAuthFields,
  reportDpopTokenType,
  setDpopActions,
};
