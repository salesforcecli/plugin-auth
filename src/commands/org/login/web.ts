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

import { type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import open, { apps, AppName } from 'open';
import { Flags, SfCommand, loglevel } from '@salesforce/sf-plugins-core';
import { AuthInfo, Logger, Messages, OAuth2Config, SfError, WebOAuthServer } from '@salesforce/core';
import { Env } from '@salesforce/kit';
import common, { type AuthFields } from '../../../common.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('@salesforce/plugin-auth', 'web.login');
const commonMessages = Messages.loadMessages('@salesforce/plugin-auth', 'messages');

export const CODE_BUILDER_STATE_ENV_VAR = 'CODE_BUILDER_STATE';

export const getVerificationCode = (codeBuilderState: string): string => {
  const hash = createHash('sha256').update(codeBuilderState, 'utf8').digest('hex');
  return hash.substring(0, 4);
};

export type ExecuteLoginFlowParams = {
  oauthConfig: OAuth2Config;
  browser?: string;
  scopes?: string;
  dpop?: boolean;
} & ({ clientApp: { name: string; username: string } } | { clientApp?: undefined });

export default class LoginWeb extends SfCommand<AuthFields> {
  public static readonly summary = messages.getMessage('summary');
  public static readonly description = messages.getMessage('description');
  public static readonly examples = messages.getMessages('examples');
  public static readonly deprecateAliases = true;
  public static readonly aliases = ['force:auth:web:login', 'auth:web:login'];

  public static readonly flags = {
    browser: Flags.option({
      char: 'b',
      summary: messages.getMessage('flags.browser.summary'),
      description: messages.getMessage('flags.browser.description'),
      options: ['chrome', 'edge', 'firefox'], // These are ones supported by "open" package
    })(),
    'client-id': Flags.string({
      char: 'i',
      summary: commonMessages.getMessage('flags.client-id.summary'),
      deprecateAliases: true,
      aliases: ['clientid'],
    }),
    'instance-url': Flags.url({
      char: 'r',
      summary: commonMessages.getMessage('flags.instance-url.summary'),
      description: commonMessages.getMessage('flags.instance-url.description'),
      deprecateAliases: true,
      aliases: ['instanceurl', 'l'],
    }),
    'set-default-dev-hub': Flags.boolean({
      char: 'd',
      summary: commonMessages.getMessage('flags.set-default-dev-hub.summary'),
      deprecateAliases: true,
      aliases: ['setdefaultdevhubusername', 'setdefaultdevhub', 'v'],
    }),
    'set-default': Flags.boolean({
      char: 's',
      summary: commonMessages.getMessage('flags.set-default.summary'),
      deprecateAliases: true,
      aliases: ['setdefaultusername'],
    }),
    alias: Flags.string({
      char: 'a',
      summary: commonMessages.getMessage('flags.alias.summary'),
      deprecateAliases: true,
      aliases: ['setalias'],
    }),
    'no-prompt': Flags.boolean({
      char: 'p',
      summary: commonMessages.getMessage('flags.no-prompt.summary'),
      required: false,
      hidden: true,
      deprecateAliases: true,
      aliases: ['noprompt'],
    }),
    loglevel,
    'client-app': Flags.string({
      char: 'c',
      summary: messages.getMessage('flags.client-app.summary'),
      dependsOn: ['username'],
      deprecated: { message: messages.getMessage('flags.deprecated', ['client-app']) },
    }),
    username: Flags.string({
      summary: messages.getMessage('flags.username.summary'),
      dependsOn: ['client-app'],
      deprecated: { message: messages.getMessage('flags.deprecated', ['username']) },
    }),
    dpop: Flags.boolean({
      summary: commonMessages.getMessage('flags.dpop.summary'),
      description: commonMessages.getMessage('flags.dpop.description'),
      default: false,
      allowNo: true,
    }),
    scopes: Flags.string({
      summary: messages.getMessage('flags.scopes.summary'),
      parse: async (input: string) => {
        if (input.includes(',')) {
          throw new SfError(messages.getMessage('flags.scopes.invalidFormat'));
        }
        return Promise.resolve(input);
      },
    }),
  };

  private logger = Logger.childFromRoot(this.constructor.name);

  public async run(): Promise<AuthFields> {
    const { flags, metadata } = await this.parse(LoginWeb);
    // Client app tokens are always bearer tokens. Reject an explicit --dpop, but accept --no-dpop and a defaulted value.
    if (flags['client-app'] && flags.dpop && !metadata.flags.dpop?.setFromDefault) {
      throw messages.createError('error.dpopWithClientApp');
    }
    if (isContainerMode()) {
      throw new SfError(messages.getMessage('error.headlessWebAuth'));
    }

    // Display verification code for Code Builder mode if env is set
    const env = new Env();
    const codeBuilderState = env.getString(CODE_BUILDER_STATE_ENV_VAR);
    if (codeBuilderState) {
      const verificationCode = getVerificationCode(codeBuilderState);

      this.log(messages.getMessage('verificationCode', [verificationCode]));
    }

    if (await common.shouldExitCommand(flags['no-prompt'])) return {};

    // Add ca/eca to already existing auth info.
    // TODO: deprecate Client App login until use-case arises.
    if (flags['client-app'] && flags.username) {
      // 1. get username authinfo
      const userAuthInfo = await AuthInfo.create({
        username: flags.username,
      });

      // 2. web-auth and save name, clientId, accessToken, and refreshToken in `apps` object
      const oauthConfig: OAuth2Config = {
        loginUrl: userAuthInfo.getFields().loginUrl,
        clientId: flags['client-id'],
        ...{ clientSecret: await this.secretPrompt({ message: commonMessages.getMessage('clientSecretStdin') }) },
      };

      await this.executeLoginFlow({
        oauthConfig,
        browser: flags.browser,
        clientApp: { name: flags['client-app'], username: flags.username },
        scopes: flags.scopes,
      });

      this.logSuccess(messages.getMessage('linkedClientApp', [flags['client-app'], flags.username]));

      return common.redactAuthFields(userAuthInfo.getFields(true));
    }

    const oauthConfig: OAuth2Config = {
      loginUrl: await common.resolveLoginUrl(flags['instance-url']?.href),
      clientId: flags['client-id'],
      ...(flags['client-id']
        ? { clientSecret: await this.secretPrompt({ message: commonMessages.getMessage('clientSecretStdin') }) }
        : {}),
    };

    try {
      const authInfo = await this.executeLoginFlow({
        oauthConfig,
        browser: flags.browser,
        clientApp: undefined,
        scopes: flags.scopes,
        dpop: flags.dpop,
      });
      await authInfo.handleAliasAndDefaultSettings({
        alias: flags.alias,
        setDefault: flags['set-default'],
        setDefaultDevHub: flags['set-default-dev-hub'],
      });
      const fields = authInfo.getFields(true);
      await AuthInfo.identifyPossibleScratchOrgs(fields, authInfo);

      const successMsg = commonMessages.getMessage('authorizeCommandSuccess', [fields.username, fields.orgId]);
      this.logSuccess(successMsg);
      common.reportDpopTokenType(this, flags.dpop, fields.tokenType);

      return common.redactAuthFields(fields);
    } catch (err) {
      Logger.childFromRoot('LoginWebCommand').debug(err);
      if (err instanceof SfError && err.name === 'AuthCodeExchangeError') {
        err.message = messages.getMessage('invalidClientId', [err.message]);
      }
      if (err instanceof SfError) setWebDpopActions(err, flags.dpop);
      throw err;
    }
  }

  // leave it because it's stubbed in the test

  private async executeLoginFlow({
    oauthConfig,
    browser,
    clientApp,
    scopes,
    dpop,
  }: ExecuteLoginFlowParams): Promise<AuthInfo> {
    // The server handles 2 possible auth scenarios:
    // a. 1st time auth, creates auth file.
    // b. Add CA/ECA to existing auth.
    const oauthServer = await WebOAuthServer.create({
      oauthConfig: {
        ...oauthConfig,
        scope: scopes,
      },
      clientApp: clientApp?.name,
      username: clientApp?.username,
      dpop,
    });
    await oauthServer.start();
    const browserApp = browser && browser in apps ? (browser as AppName) : undefined;
    const openOptions = browserApp ? { app: { name: apps[browserApp] }, wait: false } : { wait: false };
    this.logger.debug(`Opening browser ${browserApp ?? ''}`);
    await open(oauthServer.getAuthorizationUrl(), openOptions).then((childProcess) =>
      waitForProcessExit(childProcess).then(
        () => {
          this.logger.debug(`Successfully opened browser ${browserApp ?? ''}`);
        },
        () => {
          this.logger.debug(`Failed to open browser ${browserApp ?? ''}`);
          throw messages.createError('error.cannotOpenBrowser', [browserApp], [browserApp]);
        }
      )
    );
    return oauthServer.authorizeAndSave();
  }
}

// Exported for testing — resolves when the child process exits with code 0/null, rejects on non-zero.
export function waitForProcessExit(childProcess: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const handleExit = (code: number | null): void => {
      if (code && code > 0) {
        reject(new Error(`Process exited with code ${code}`));
      } else {
        resolve();
      }
    };

    // On fast systems (especially Linux), the child process may have already
    // exited before we register the handler — call it directly in that case.
    if (childProcess.exitCode !== null) {
      handleExit(childProcess.exitCode);
    } else {
      childProcess.on('exit', handleExit);
    }
  });
}

/**
 * Replaces core's flag-neutral DPoP advice with advice that names this command's flag.
 *
 * @param err The error thrown by the login flow. Its `actions` are changed in place.
 * @param dpop Whether the login requested DPoP.
 */
const setWebDpopActions = (err: Error & { actions?: string[] }, dpop: boolean): void => {
  common.setDpopActions(err);
  // Core adds DPoP advice to the timeout only when the login didn't use DPoP.
  if (err.name === 'AuthTimeoutError' && !dpop && err.actions?.length) {
    err.actions = messages.getMessages('authTimeoutWithoutDpop.actions');
  }
};

const isContainerMode = (): boolean => {
  const env = new Env();
  const containerMode = env.getBoolean('SF_CONTAINER_MODE') || env.getBoolean('SFDX_CONTAINER_MODE');
  const codeBuilder = env.getBoolean('CODE_BUILDER');
  return containerMode && !codeBuilder;
};
