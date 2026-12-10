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

/* eslint-disable @typescript-eslint/ban-ts-comment */

import { Config } from '@oclif/core';
import type sinon from 'sinon';
import { AuthFields, AuthInfo, SfError, Messages } from '@salesforce/core';
import { MockTestOrgData, TestContext } from '@salesforce/core/testSetup';
import { StubbedType, stubInterface, stubMethod } from '@salesforce/ts-sinon';
import { assert, expect } from 'chai';
import { Env } from '@salesforce/kit';
import { SfCommand, Ux } from '@salesforce/sf-plugins-core';
import LoginWeb, {
  ExecuteLoginFlowParams,
  CODE_BUILDER_STATE_ENV_VAR,
  getVerificationCode,
} from '../../../../src/commands/org/login/web.js';

describe('org:login:web', () => {
  Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
  const messages = Messages.loadMessages('@salesforce/plugin-auth', 'web.login');
  const $$ = new TestContext();
  const testData = new MockTestOrgData();
  const config = stubInterface<Config>($$.SANDBOX, {
    runHook: async () =>
      Promise.resolve({
        successes: [],
        failures: [],
      }),
  });
  let authFields: AuthFields;
  let authInfoStub: StubbedType<AuthInfo>;
  let uxStub: StubbedType<Ux>;

  async function createNewLoginCommand(
    flags: string[] = [],
    promptAnswer = false,
    clientSecret = ''
  ): Promise<LoginWeb> {
    authFields = await testData.getConfig();
    $$.SANDBOX.stub(SfCommand.prototype, 'secretPrompt').resolves(clientSecret);
    $$.SANDBOX.stub(SfCommand.prototype, 'confirm').resolves(promptAnswer);

    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });

    stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').resolves(authInfoStub);
    $$.SANDBOX.stub(AuthInfo, 'listAllAuthorizations').resolves([]);

    // @ts-ignore
    const login = new LoginWeb(flags, config);
    // @ts-ignore because protected member
    login.ux = uxStub;
    // @ts-ignore because protected member
    login.flags = Object.assign({}, { noprompt: true }, flags);
    return login;
  }

  async function createNewLoginCommandWithError(errorName: string): Promise<LoginWeb> {
    authFields = await testData.getConfig();
    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });
    stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').throws(() => new SfError('error!', errorName));
    uxStub = stubInterface<Ux>($$.SANDBOX, {});

    // @ts-ignore
    const login = new LoginWeb([], config);
    // @ts-ignore because protected member
    login.ux = uxStub;
    // @ts-ignore because protected member
    login.flags = { noprompt: true };
    return login;
  }

  it('should return auth fields after successful auth', async () => {
    const login = await createNewLoginCommand([], false, undefined);
    const result = await login.run();
    expect(result.accessToken).to.include('[REDACTED]');
    expect(result.refreshToken).to.be.undefined;
    expect(result.clientSecret).to.be.undefined;
    expect(result.username).to.equal(authFields.username);
  });

  it('should set alias', async () => {
    const login = await createNewLoginCommand(['--alias', 'MyAlias'], false, undefined);
    const result = await login.run();
    expect(result.accessToken).to.include('[REDACTED]');
    expect(result.refreshToken).to.be.undefined;
    expect(result.clientSecret).to.be.undefined;
    expect(result.username).to.equal(authFields.username);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: 'MyAlias',
        setDefaultDevHub: undefined,
        setDefault: undefined,
      },
    ]);
  });

  it('should set target-org', async () => {
    const login = await createNewLoginCommand(['--set-default'], false, undefined);
    const result = await login.run();
    expect(result.accessToken).to.include('[REDACTED]');
    expect(result.refreshToken).to.be.undefined;
    expect(result.clientSecret).to.be.undefined;
    expect(result.username).to.equal(authFields.username);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
  });

  it('should set target-dev-hub', async () => {
    const login = await createNewLoginCommand(['--set-default-dev-hub'], false, undefined);
    const result = await login.run();
    expect(result.accessToken).to.include('[REDACTED]');
    expect(result.refreshToken).to.be.undefined;
    expect(result.clientSecret).to.be.undefined;
    expect(result.username).to.equal(authFields.username);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
  });

  it('should throw headless auth error when in container mode (SFDX_CONTAINER_MODE)', async () => {
    stubMethod($$.SANDBOX, Env.prototype, 'getBoolean').withArgs('SFDX_CONTAINER_MODE').returns(true);
    const login = await createNewLoginCommand([], false, undefined);
    try {
      await login.run();
      assert(false, 'should throw headless auth error');
    } catch (error) {
      const err = error as SfError;
      expect(err.name).to.equal('SfError');
    }
  });
  it('should throw headless auth error when in container mode (SF_CONTAINER_MODE)', async () => {
    stubMethod($$.SANDBOX, Env.prototype, 'getBoolean').withArgs('SF_CONTAINER_MODE').returns(true);
    const login = await createNewLoginCommand([], false, undefined);
    try {
      await login.run();
      assert(false, 'should throw headless auth error');
    } catch (error) {
      const err = error as SfError;
      expect(err.name).to.equal('SfError');
    }
  });

  it('should NOT throw headless auth error for CODE_BUILDER auth', async () => {
    stubMethod($$.SANDBOX, Env.prototype, 'getBoolean').withArgs('CODE_BUILDER').returns(true);
    const login = await createNewLoginCommand([], false, undefined);
    const result = await login.run();
    expect(result.accessToken).to.include('[REDACTED]');
    expect(result.refreshToken).to.be.undefined;
    expect(result.clientSecret).to.be.undefined;
    expect(result.username).to.equal(authFields.username);
  });

  it('should prompt for client secret when clientid is present', async () => {
    const login = await createNewLoginCommand(['--client-id', 'CoffeeBeans'], false, undefined);
    await login.run();
  });

  it('should show invalidClientId error if AuthCodeExchangeError', async () => {
    const login = await createNewLoginCommandWithError('AuthCodeExchangeError');
    try {
      await login.run();
      assert(false, 'should throw error');
    } catch (e) {
      const err = e as SfError;
      expect(err.message).to.include('Invalid client credentials');
    }
  });

  it('should show generic error if there is an error', async () => {
    const login = await createNewLoginCommandWithError('SomeOtherError');
    try {
      await login.run();
      assert(false, 'should throw error');
    } catch (e) {
      const err = e as SfError;
      expect(err.message).to.include('error!');
    }
  });

  it('should pass scopes flag to executeLoginFlow when scopes are provided', async () => {
    authFields = await testData.getConfig();
    $$.SANDBOX.stub(SfCommand.prototype, 'secretPrompt').resolves('');
    $$.SANDBOX.stub(SfCommand.prototype, 'confirm').resolves(false);

    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });

    // Create the stub and capture it for verification
    const executeLoginFlowStub = stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').resolves(authInfoStub);
    $$.SANDBOX.stub(AuthInfo, 'listAllAuthorizations').resolves([]);

    // @ts-ignore
    const login = new LoginWeb(['--scopes', 'api web refresh_token'], config);
    // @ts-ignore because protected member
    login.ux = uxStub;
    // @ts-ignore because protected member
    login.flags = { noprompt: true, scopes: 'api web refresh_token' };

    await login.run();

    // Verify that executeLoginFlow was called with the scopes parameter
    expect(executeLoginFlowStub.callCount).to.equal(1);
    const callArgs = executeLoginFlowStub.getCall(0).args[0] as ExecuteLoginFlowParams;
    expect(callArgs.scopes).to.equal('api web refresh_token'); // scopes should be present in the object
  });

  it('should pass undefined scopes to executeLoginFlow when scopes flag is not provided', async () => {
    authFields = await testData.getConfig();
    $$.SANDBOX.stub(SfCommand.prototype, 'secretPrompt').resolves('');
    $$.SANDBOX.stub(SfCommand.prototype, 'confirm').resolves(false);

    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });

    // Create the stub and capture it for verification
    const executeLoginFlowStub = stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').resolves(authInfoStub);
    $$.SANDBOX.stub(AuthInfo, 'listAllAuthorizations').resolves([]);

    // @ts-ignore
    const login = new LoginWeb([], config);
    // @ts-ignore because protected member
    login.ux = uxStub;
    // @ts-ignore because protected member
    login.flags = { noprompt: true };

    await login.run();

    // Verify that executeLoginFlow was called without scopes (undefined)
    expect(executeLoginFlowStub.callCount).to.equal(1);
    const callArgs = executeLoginFlowStub.getCall(0).args[0] as ExecuteLoginFlowParams;
    expect(callArgs.scopes).to.be.undefined;
  });

  it('should pass scopes flag to executeLoginFlow when linking client-app with scopes', async () => {
    authFields = await testData.getConfig();
    $$.SANDBOX.stub(SfCommand.prototype, 'secretPrompt').resolves('client-secret');
    $$.SANDBOX.stub(SfCommand.prototype, 'confirm').resolves(false);

    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });

    // Create the stub and capture it for verification
    const executeLoginFlowStub = stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').resolves(authInfoStub);
    // @ts-ignore
    $$.SANDBOX.stub(AuthInfo, 'create').resolves(authInfoStub);
    $$.SANDBOX.stub(AuthInfo, 'listAllAuthorizations').resolves([]);

    const login = new LoginWeb(
      ['--client-app', 'MyApp', '--username', 'test@example.com', '--scopes', 'api web'],
      // @ts-ignore
      config
    );
    // @ts-ignore because protected member
    login.ux = uxStub;
    // @ts-ignore because protected member
    login.flags = {
      noprompt: true,
      'client-app': 'MyApp',
      username: 'test@example.com',
      scopes: 'api web',
    };

    await login.run();

    // Verify that executeLoginFlow was called with the correct parameters
    expect(executeLoginFlowStub.callCount).to.equal(1);
    const callArgs = executeLoginFlowStub.getCall(0).args[0] as ExecuteLoginFlowParams;
    expect(callArgs.clientApp?.name).to.equal('MyApp');
    expect(callArgs.clientApp?.username).to.equal('test@example.com');
    expect(callArgs.scopes).to.equal('api web');
  });

  it('should pass undefined scopes to executeLoginFlow when linking client-app without scopes', async () => {
    authFields = await testData.getConfig();
    $$.SANDBOX.stub(SfCommand.prototype, 'secretPrompt').resolves('client-secret');
    $$.SANDBOX.stub(SfCommand.prototype, 'confirm').resolves(false);

    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });

    // Create the stub and capture it for verification
    const executeLoginFlowStub = stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').resolves(authInfoStub);
    // @ts-ignore
    $$.SANDBOX.stub(AuthInfo, 'create').resolves(authInfoStub);
    $$.SANDBOX.stub(AuthInfo, 'listAllAuthorizations').resolves([]);

    // @ts-ignore
    const login = new LoginWeb(['--client-app', 'MyApp', '--username', 'test@example.com'], config);
    // @ts-ignore because protected member
    login.ux = uxStub;
    // @ts-ignore because protected member
    login.flags = {
      noprompt: true,
      'client-app': 'MyApp',
      username: 'test@example.com',
    };

    await login.run();

    // Verify that executeLoginFlow was called with the correct parameters
    expect(executeLoginFlowStub.callCount).to.equal(1);
    const callArgs = executeLoginFlowStub.getCall(0).args[0] as ExecuteLoginFlowParams;
    expect(callArgs.clientApp?.name).to.equal('MyApp');
    expect(callArgs.clientApp?.username).to.equal('test@example.com');
    expect(callArgs.scopes).to.be.undefined;
  });

  it('should display verification code when CODE_BUILDER_STATE env var is set', async () => {
    const codeBuilderState = 'CODE_BUILDER_STATE';
    const envStub = $$.SANDBOX.stub(Env.prototype, 'getString');
    envStub.withArgs(CODE_BUILDER_STATE_ENV_VAR).returns(codeBuilderState);
    envStub.returns(''); // Default for other calls

    $$.SANDBOX.stub(Env.prototype, 'getBoolean').returns(false); // Prevent container mode checks

    const logStub = stubMethod($$.SANDBOX, SfCommand.prototype, 'log');

    const login = await createNewLoginCommand([], false, undefined);
    await login.run();

    // Verify that log was called with the verification code message
    const verificationCode = getVerificationCode(codeBuilderState);
    const calls = logStub.getCalls();
    const verificationCodeCall = calls.find(
      (call) => typeof call.args[0] === 'string' && call.args[0].includes(verificationCode)
    );
    expect(verificationCodeCall).to.exist;
    expect(verificationCode).to.match(/^[0-9a-f]{4}$/);
    expect(verificationCodeCall?.args[0]).to.include(messages.getMessage('verificationCode', [verificationCode]));
  });

  it('should not display verification code when CODE_BUILDER_STATE env var is not set', async () => {
    const envStub = stubMethod($$.SANDBOX, Env.prototype, 'getString');
    envStub.withArgs('CODE_BUILDER_STATE').returns(undefined);
    envStub.returns('');

    $$.SANDBOX.stub(Env.prototype, 'getBoolean').returns(false); // Prevent container mode checks

    const logStub = $$.SANDBOX.stub(SfCommand.prototype, 'log');
    const logSuccessStub = $$.SANDBOX.stub(SfCommand.prototype, 'logSuccess');

    const login = await createNewLoginCommand([], false, undefined);
    await login.run();

    // Verify that log was NOT called for verification code
    expect(logStub.callCount).to.equal(0);
    const calls = logSuccessStub.getCalls();
    const verificationCodeCall = calls.find(
      (call) => call.args[0]?.includes('Verification Code') || call.args[0]?.includes('If prompted')
    );
    expect(verificationCodeCall).to.not.exist;
    expect(logSuccessStub.callCount).to.equal(1);
  });

  describe('removed env var SF_TEMP_SHOW_SECRETS has no effect', () => {
    const SHOW_TOKENS_ENV = 'SF_TEMP_SHOW_SECRETS';

    beforeEach(() => {
      process.env[SHOW_TOKENS_ENV] = 'true';
    });

    afterEach(() => {
      delete process.env[SHOW_TOKENS_ENV];
    });

    it('still redacts auth fields and emits no warning', async () => {
      const login = await createNewLoginCommand([], false, undefined);
      const warnStub = $$.SANDBOX.stub(login, 'warn');
      const result = await login.run();
      expect(result.accessToken).to.include('[REDACTED]');
      expect(result.username).to.equal(authFields.username);
      expect(warnStub.args.flat().some((arg) => typeof arg === 'string' && arg.includes('SF_TEMP_SHOW_SECRETS'))).to.be
        .false;
    });
  });

  describe('browser selection', () => {
    const originalEnv = process.env.SF_ORG_BROWSER;

    beforeEach(() => {
      delete process.env.SF_ORG_BROWSER;
    });

    afterEach(() => {
      if (originalEnv === undefined) delete process.env.SF_ORG_BROWSER;
      else process.env.SF_ORG_BROWSER = originalEnv;
    });

    const runAndGetBrowser = async (flags: string[] = []): Promise<{ browser?: string; login: LoginWeb }> => {
      const login = await createNewLoginCommand(flags, false, undefined);
      await login.run();
      // executeLoginFlow was stubbed by createNewLoginCommand
      const stub = (LoginWeb.prototype as unknown as { executeLoginFlow: sinon.SinonStub }).executeLoginFlow;
      return { browser: (stub.getCall(0).args[0] as ExecuteLoginFlowParams).browser, login };
    };

    it('accepts brave and safari as --browser values', () => {
      expect(LoginWeb.flags.browser.options).to.include.members(['brave', 'safari']);
    });

    it('uses no browser (the system default) when nothing is configured', async () => {
      const { browser } = await runAndGetBrowser();
      expect(browser).to.be.undefined;
    });

    it('uses the browser from local or global config', async () => {
      await $$.stubConfig({ 'org-browser': 'brave' });
      const { browser } = await runAndGetBrowser();
      expect(browser).to.equal('brave');
    });

    it('prefers SF_ORG_BROWSER over config', async () => {
      await $$.stubConfig({ 'org-browser': 'brave' });
      process.env.SF_ORG_BROWSER = 'firefox';
      const { browser } = await runAndGetBrowser();
      expect(browser).to.equal('firefox');
    });

    it('prefers the --browser flag over config', async () => {
      await $$.stubConfig({ 'org-browser': 'brave' });
      // createNewLoginCommand sets login.flags itself, so set the flag through the parsed flags
      authFields = await testData.getConfig();
      $$.SANDBOX.stub(SfCommand.prototype, 'secretPrompt').resolves('');
      $$.SANDBOX.stub(SfCommand.prototype, 'confirm').resolves(false);
      authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, { getFields: () => authFields });
      const executeLoginFlowStub = stubMethod($$.SANDBOX, LoginWeb.prototype, 'executeLoginFlow').resolves(
        authInfoStub
      );
      $$.SANDBOX.stub(AuthInfo, 'listAllAuthorizations').resolves([]);
      // @ts-ignore
      const login = new LoginWeb(['--browser', 'chrome'], config);
      // @ts-ignore because protected member
      login.ux = uxStub;
      await login.run();
      expect((executeLoginFlowStub.getCall(0).args[0] as ExecuteLoginFlowParams).browser).to.equal('chrome');
    });

    it('warns about and ignores an unsupported configured browser', async () => {
      process.env.SF_ORG_BROWSER = 'netscape';
      const login = await createNewLoginCommand([], false, undefined);
      const warnStub = $$.SANDBOX.stub(login, 'warn');
      await login.run();
      const stub = (LoginWeb.prototype as unknown as { executeLoginFlow: sinon.SinonStub }).executeLoginFlow;
      expect((stub.getCall(0).args[0] as ExecuteLoginFlowParams).browser).to.be.undefined;
      expect((warnStub.args.flat() as string[]).join(' ')).to.include('netscape');
    });
  });
});
