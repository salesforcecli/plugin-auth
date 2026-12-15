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

import { ConfigContents, SfdcUrl, SfProject, Global, Mode, Messages } from '@salesforce/core';
import { assert, expect } from 'chai';
import { TestContext, uniqid } from '@salesforce/core/testSetup';
import common from '../src/common.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('@salesforce/plugin-auth', 'messages');

const projectSetup = async ($$: TestContext, inProject = true, contents?: ConfigContents): Promise<void> => {
  $$.inProject(inProject);
  if (inProject) {
    if (contents) {
      $$.setConfigStubContents('SfProjectJson', contents);
      if ($$.configStubs.SfProjectJson) {
        $$.configStubs.SfProjectJson.retrieveContents = async (): Promise<ConfigContents> => contents;
      }
    }
  }
  return Promise.resolve();
};

describe('common unit tests', () => {
  const $$ = new TestContext();
  beforeEach(() => {
    // force a new id for each test so a unique project is used
    $$.id = uniqid();
  });
  describe('production url', () => {
    it('should return production URL if not in a dx project', async () => {
      await projectSetup($$, false);
      const loginUrl = await common.resolveLoginUrl(undefined);
      expect(loginUrl).to.equal(SfdcUrl.PRODUCTION);
    });
    it('should return production URL if project with property sfdcLoginUrl absent', async () => {
      await projectSetup($$, true, {
        packageDirectories: [
          {
            path: 'force-app',
            default: true,
          },
        ],
        sourceApiVersion: '50.0',
      });
      const loginUrl = await common.resolveLoginUrl(undefined);
      expect(loginUrl).to.equal(`${SfdcUrl.PRODUCTION}/`);
    });
    it('should return production URL if project with property sfdcLoginUrl present', async () => {
      await projectSetup($$, true, {
        packageDirectories: [
          {
            path: 'force-app',
            default: true,
          },
        ],
        sfdcLoginUrl: 'https://login.salesforce.com',
        sourceApiVersion: '50.0',
      });
      const loginUrl = await common.resolveLoginUrl(undefined);
      expect(loginUrl).to.equal(`${SfdcUrl.PRODUCTION}/`);
    });
    it('should throw on lightning login URL in sfdcLoginUrl property', async () => {
      await projectSetup($$, true, {
        packageDirectories: [
          {
            path: 'force-app',
            default: true,
          },
        ],
        sfdcLoginUrl: 'https://shanedevhub.lightning.force.com',
        sourceApiVersion: '50.0',
      });
      try {
        await common.resolveLoginUrl(undefined);
        expect.fail('This test is failing because it is expecting an error that is never thrown');
      } catch (error) {
        assert(error instanceof Error);
        expect(error.name).to.equal('LightningDomain');
      }
    });
    it('should throw on lightning login URL passed in to resolveLoginUrl()', async () => {
      await projectSetup($$, true);
      try {
        await common.resolveLoginUrl('https://shanedevhub.lightning.force.com');
        expect.fail('This test is failing because it is expecting an error that is never thrown');
      } catch (error) {
        assert(error instanceof Error);
        expect(error.name).to.equal('LightningDomain');
      }
    });

    it('should allow a domain containing lightning in its login URL', async () => {
      await projectSetup($$, true);
      const loginUrl = await common.resolveLoginUrl('https://mycompany-lightning.my.salesforce.com');
      expect(loginUrl).equals('https://mycompany-lightning.my.salesforce.com');
    });

    it('should throw on internal lightning login URL passed in to resolveLoginUrl()', async () => {
      await projectSetup($$, true);
      try {
        await common.resolveLoginUrl('https://dro000000osjp2a0.test1.lightning.pc-rnd.force.com/');
        expect.fail('This test is failing because it is expecting an error that is never thrown');
      } catch (error) {
        assert(error instanceof Error);
        expect(error.name).to.equal('LightningDomain');
      }
    });
  });
  describe('sfdcLoginUrl normalization', () => {
    const stubProjectLoginUrl = (sfdcLoginUrl: string): void => {
      $$.inProject(true);
      $$.SANDBOXES.PROJECT.stub(SfProject.prototype, 'resolveProjectConfig').resolves({
        packageDirectories: [{ path: 'force-app', default: true }],
        sfdcLoginUrl,
        sourceApiVersion: '50.0',
      });
    };

    it('should percent-encode a double-quote in a project sfdcLoginUrl', async () => {
      stubProjectLoginUrl('https://evil.com/"; calc; "');
      const loginUrl = await common.resolveLoginUrl(undefined);
      expect(loginUrl).to.not.include('"');
      expect(loginUrl).to.equal('https://evil.com/%22;%20calc;%20%22');
    });
    it('should fall back to production URL when the project sfdcLoginUrl is malformed', async () => {
      stubProjectLoginUrl('https://evil.com"; calc; "');
      const loginUrl = await common.resolveLoginUrl(undefined);
      expect(loginUrl).to.equal(SfdcUrl.PRODUCTION);
    });
  });

  describe('custom login url', () => {
    const INSTANCE_URL_1 = 'https://example.com';
    const INSTANCE_URL_2 = 'https://some.other.com';

    it('should return custom login URL if not in a dx project and instance-url given', async () => {
      await projectSetup($$, false);
      const loginUrl = await common.resolveLoginUrl(INSTANCE_URL_1);
      expect(loginUrl).to.equal(INSTANCE_URL_1);
    });
    it('should return custom login URL if project with property sfdcLoginUrl absent and instance-url given', async () => {
      await projectSetup($$, true, {
        contents: {
          packageDirectories: [
            {
              path: 'force-app',
              default: true,
            },
          ],
          sourceApiVersion: '50.0',
        },
      });
      const loginUrl = await common.resolveLoginUrl(INSTANCE_URL_1);
      expect(loginUrl).to.equal(INSTANCE_URL_1);
    });
    it('should return custom login URL if project with property sfdcLoginUrl present and not equal to production URL', async () => {
      $$.inProject(true);
      $$.SANDBOXES.PROJECT.stub(SfProject.prototype, 'resolveProjectConfig').resolves({
        packageDirectories: [{ path: 'force-app', default: true }],
        sfdcLoginUrl: INSTANCE_URL_2,
        sourceApiVersion: '50.0',
      });
      const loginUrl = await common.resolveLoginUrl(undefined);
      expect(loginUrl).to.equal(`${INSTANCE_URL_2}/`);
    });
    it('should return custom login URL 1 if project with property sfdcLoginUrl equal to custom url 2', async () => {
      await projectSetup($$, true, {
        contents: {
          packageDirectories: [
            {
              path: 'force-app',
              default: true,
            },
          ],
          sfdcLoginUrl: INSTANCE_URL_2,
          sourceApiVersion: '50.0',
        },
      });
      const loginUrl = await common.resolveLoginUrl(INSTANCE_URL_1);
      expect(loginUrl).to.equal(INSTANCE_URL_1);
    });
  });

  describe('shouldExitCommand', () => {
    it('should not exit if noPrompt is true', async () => {
      const shouldExit = await common.shouldExitCommand(true);
      expect(shouldExit).to.be.false;
    });
    it('should not exit if not DEMO mode', async () => {
      $$.SANDBOX.stub(Global, 'getEnvironmentMode').returns(Mode.PRODUCTION);
      const shouldExit = await common.shouldExitCommand();
      expect(shouldExit).to.be.false;
    });
  });

  describe('redactAuthFields', () => {
    it('removes the DPoP nonce and keeps the token type and key reference', () => {
      const result = common.redactAuthFields({
        accessToken: 'token',
        dpopNonce: 'nonce',
        tokenType: 'DPoP',
        dpopKeyReference: 'key-ref',
      });
      expect(result).to.not.have.property('dpopNonce');
      expect(result.tokenType).to.equal('DPoP');
      expect(result.dpopKeyReference).to.equal('key-ref');
    });

    it('redacts the tokens and removes the client secret of linked client apps', () => {
      const result = common.redactAuthFields({
        accessToken: 'token',
        clientApps: {
          myApp: {
            clientId: 'my-client-id',
            clientSecret: 'app-secret',
            accessToken: 'app-access-token',
            refreshToken: 'app-refresh-token',
            oauthFlow: 'web',
          },
        },
      });
      const output = JSON.stringify(result);
      for (const secret of ['app-secret', 'app-access-token', 'app-refresh-token']) {
        expect(output).to.not.include(secret);
      }
      expect(result.clientApps?.myApp).to.deep.equal({
        clientId: 'my-client-id',
        oauthFlow: 'web',
        accessToken: '[REDACTED] Client app tokens are not shown',
        refreshToken: '[REDACTED] Client app tokens are not shown',
      });
    });

    it('drops malformed client app entries instead of throwing', () => {
      const clientApps = {
        good: { clientId: 'my-client-id', accessToken: 'a', refreshToken: 'r', oauthFlow: 'web' },
        bad: null,
      } as unknown as NonNullable<Parameters<typeof common.redactAuthFields>[0]['clientApps']>;
      const result = common.redactAuthFields({ accessToken: 'token', clientApps });
      expect(Object.keys(result.clientApps ?? {})).to.deep.equal(['good']);
    });

    it('does not add clientApps when there are no linked client apps', () => {
      const result = common.redactAuthFields({ accessToken: 'token' });
      expect(result).to.not.have.property('clientApps');
    });
  });

  describe('reportDpopTokenType', () => {
    const reporter = () => ({ log: $$.SANDBOX.stub(), warn: $$.SANDBOX.stub() });

    it('prints nothing when DPoP was not requested', () => {
      const r = reporter();
      common.reportDpopTokenType(r, false, 'Bearer');
      expect(r.log.called).to.be.false;
      expect(r.warn.called).to.be.false;
    });

    it('logs that the token is DPoP-bound when the org issued one', () => {
      const r = reporter();
      common.reportDpopTokenType(r, true, 'DPoP');
      expect(r.log.calledOnceWith(messages.getMessage('dpopTokenIssued'))).to.be.true;
      expect(r.warn.called).to.be.false;
    });

    for (const tokenType of ['Bearer', undefined] as const) {
      it(`warns when DPoP was requested and the token type is ${String(tokenType)}`, () => {
        const r = reporter();
        common.reportDpopTokenType(r, true, tokenType);
        expect(r.warn.calledOnceWith(messages.getMessage('dpopTokenNotIssued'))).to.be.true;
        expect(r.log.called).to.be.false;
      });
    }
  });
});
