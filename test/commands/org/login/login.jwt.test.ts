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

import { AuthFields, AuthInfo, Messages, SfError } from '@salesforce/core';
import { MockTestOrgData, TestContext } from '@salesforce/core/testSetup';
import { StubbedType, stubInterface } from '@salesforce/ts-sinon';
import { expect } from 'chai';
import type sinon from 'sinon';
import { stubSfCommandUx, stubUx } from '@salesforce/sf-plugins-core';
import LoginJwt from '../../../../src/commands/org/login/jwt.js';

type Options = {
  authInfoCreateFails?: boolean;
  authInfoCreateError?: Error;
  existingAuth?: boolean;
  tokenType?: AuthFields['tokenType'];
};

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const commonMessages = Messages.loadMessages('@salesforce/plugin-auth', 'messages');

describe('org:login:jwt', () => {
  const $$ = new TestContext();

  const testData = new MockTestOrgData();
  let authFields: AuthFields;
  let authInfoStub: StubbedType<AuthInfo>;
  let createStub: sinon.SinonStub;

  async function prepareStubs(options: Options = {}): Promise<void> {
    authFields = await testData.getConfig();
    delete authFields.isDevHub;
    if (options.tokenType) authFields.tokenType = options.tokenType;

    authInfoStub = stubInterface<AuthInfo>($$.SANDBOX, {
      getFields: () => authFields,
    });

    await $$.stubAuths(testData);

    if (options.authInfoCreateError) {
      createStub = $$.SANDBOX.stub(AuthInfo, 'create').throws(options.authInfoCreateError);
    } else if (options.authInfoCreateFails) {
      createStub = $$.SANDBOX.stub(AuthInfo, 'create').throws(new Error('invalid client id'));
    } else if (options.existingAuth) {
      createStub = $$.SANDBOX.stub(AuthInfo, 'create')
        .onFirstCall()
        .throws(new SfError('auth exists', 'AuthInfoOverwriteError'))
        .onSecondCall()
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        .resolves(authInfoStub);
    } else {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      createStub = $$.SANDBOX.stub(AuthInfo, 'create').resolves(authInfoStub);
    }

    stubUx($$.SANDBOX);
  }

  it('should return auth fields', async () => {
    await prepareStubs();
    const response = await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456', '--json']);
    expect(response.username).to.equal(testData.username);
  });

  it('should set alias when -a is provided', async () => {
    await prepareStubs();
    await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456', '-a', 'MyAlias', '--json']);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
  });

  it('should set target-org to alias when -s and -a are provided', async () => {
    await prepareStubs();
    await LoginJwt.run([
      '-u',
      testData.username,
      '-f',
      'path/to/key.json',
      '-i',
      '123456',
      '-a',
      'MyAlias',
      '-s',
      '--json',
    ]);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: 'MyAlias',
        setDefaultDevHub: undefined,
        setDefault: true,
      },
    ]);
  });

  it('should set target-org to username when -s is provided', async () => {
    await prepareStubs();
    await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456', '-s', '--json']);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: undefined,
        setDefaultDevHub: undefined,
        setDefault: true,
      },
    ]);
  });

  it('should set target-dev-hub to alias when -d and -a are provided', async () => {
    await prepareStubs();
    await LoginJwt.run([
      '-u',
      testData.username,
      '-f',
      'path/to/key.json',
      '-i',
      '123456',
      '-a',
      'MyAlias',
      '-d',
      '--json',
    ]);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: 'MyAlias',
        setDefaultDevHub: true,
        setDefault: undefined,
      },
    ]);
  });

  it('should set target-dev-hub to username when -d is provided', async () => {
    await prepareStubs();
    await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456', '-d', '--json']);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: undefined,
        setDefaultDevHub: true,
        setDefault: undefined,
      },
    ]);
  });

  it('should set target-org and target-dev-hub to username when -d and -s are provided', async () => {
    await prepareStubs();
    await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456', '-d', '-s', '--json']);
    expect(authInfoStub.setAlias.callCount).to.equal(0);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: undefined,
        setDefaultDevHub: true,
        setDefault: true,
      },
    ]);
  });

  it('should set target-org and target-dev-hub to alias when -a, -d, and -s are provided', async () => {
    await prepareStubs();
    await LoginJwt.run([
      '-u',
      testData.username,
      '-f',
      'path/to/key.json',
      '-i',
      '123456',
      '-d',
      '-s',
      '-a',
      'MyAlias',
      '--json',
    ]);
    expect(authInfoStub.handleAliasAndDefaultSettings.callCount).to.equal(1);
    expect(authInfoStub.handleAliasAndDefaultSettings.args[0]).to.deep.equal([
      {
        alias: 'MyAlias',
        setDefaultDevHub: true,
        setDefault: true,
      },
    ]);
  });

  it('should throw an error when client id is invalid', async () => {
    await prepareStubs({ authInfoCreateFails: true });
    try {
      await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456INVALID', '--json']);
      expect.fail('Should have thrown an error');
    } catch (e) {
      expect(e).to.be.instanceOf(Error);
      const jwtAuthError = e as SfError;
      expect(jwtAuthError.message).to.include('We encountered a JSON web token error');
      expect(jwtAuthError.message).to.include('invalid client id');
      expect(jwtAuthError.cause, 'JwtAuthErrors should include original error as the cause').to.be.ok;
    }
  });

  it('should not throw an error when the authorization already exists', async () => {
    await prepareStubs({ existingAuth: true });
    try {
      await LoginJwt.run(['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456', '--json']);
    } catch (_e) {
      expect.fail('Should not have thrown an error');
    }
  });

  describe('--dpop', () => {
    const baseArgs = (): string[] => ['-u', testData.username, '-f', 'path/to/key.json', '-i', '123456'];
    const dpopArg = (call: number): unknown => (createStub.getCall(call).args[0] as { dpop?: boolean }).dpop;

    it('passes dpop: false to AuthInfo.create when the flag is omitted', async () => {
      await prepareStubs();
      await LoginJwt.run([...baseArgs(), '--json']);
      expect(dpopArg(0)).to.equal(false);
    });

    it('passes dpop: true to AuthInfo.create with --dpop', async () => {
      await prepareStubs({ tokenType: 'DPoP' });
      await LoginJwt.run([...baseArgs(), '--dpop', '--json']);
      expect(dpopArg(0)).to.equal(true);
    });

    it('passes dpop: false to AuthInfo.create with --no-dpop', async () => {
      await prepareStubs();
      await LoginJwt.run([...baseArgs(), '--no-dpop', '--json']);
      expect(dpopArg(0)).to.equal(false);
    });

    it('passes dpop to both AuthInfo.create calls when the authorization already exists', async () => {
      await prepareStubs({ existingAuth: true, tokenType: 'DPoP' });
      await LoginJwt.run([...baseArgs(), '--dpop', '--json']);
      // Only the login attempts pass oauth2Options. Core also calls AuthInfo.create with just a username to look up
      // saved auths (AuthInfo.identifyPossibleScratchOrgs -> listAllAuthorizations). The number of lookups depends on
      // core, so check their shape instead of the total call count.
      const calls = createStub.getCalls();
      const loginCalls = calls.filter((c) => 'oauth2Options' in (c.args[0] as object));
      const otherCallKeys = calls.filter((c) => !loginCalls.includes(c)).map((c) => Object.keys(c.args[0] as object));
      expect(loginCalls).to.have.length(2);
      expect(otherCallKeys).to.deep.equal(otherCallKeys.map(() => ['username']));
      expect(loginCalls.map((c) => (c.args[0] as { dpop?: boolean }).dpop)).to.deep.equal([true, true]);
    });

    it('throws DpopRequiredForLoginError unwrapped, with an action that names --dpop', async () => {
      await prepareStubs({
        authInfoCreateError: new SfError('The app requires DPoP.', 'DpopRequiredForLoginError', ['core action']),
      });
      try {
        await LoginJwt.run([...baseArgs(), '--json']);
        expect.fail('Should have thrown an error');
      } catch (e) {
        const err = e as SfError;
        expect(err.name).to.equal('DpopRequiredForLoginError');
        expect(err.actions).to.deep.equal(commonMessages.getMessages('dpopRequiredForLogin.actions'));
      }
    });

    it('prints no token type when DPoP was not requested', async () => {
      await prepareStubs({ tokenType: 'Bearer' });
      const uxStubs = stubSfCommandUx($$.SANDBOX);
      await LoginJwt.run(baseArgs());
      expect(uxStubs.warn.calledWith(commonMessages.getMessage('dpopTokenNotIssued'))).to.be.false;
      expect(uxStubs.log.calledWith(commonMessages.getMessage('dpopTokenIssued'))).to.be.false;
    });

    it('warns when --dpop was requested but the org returned a bearer token', async () => {
      await prepareStubs({ tokenType: 'Bearer' });
      const uxStubs = stubSfCommandUx($$.SANDBOX);
      await LoginJwt.run([...baseArgs(), '--dpop']);
      expect(uxStubs.warn.calledWith(commonMessages.getMessage('dpopTokenNotIssued'))).to.be.true;
    });

    it('logs that the token is DPoP-bound when the org issued one', async () => {
      await prepareStubs({ tokenType: 'DPoP' });
      const uxStubs = stubSfCommandUx($$.SANDBOX);
      await LoginJwt.run([...baseArgs(), '--dpop']);
      expect(uxStubs.log.calledWith(commonMessages.getMessage('dpopTokenIssued'))).to.be.true;
      expect(uxStubs.warn.calledWith(commonMessages.getMessage('dpopTokenNotIssued'))).to.be.false;
    });
  });
});
