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

import { expect } from 'chai';
import { apps } from 'open';
import { TestContext } from '@salesforce/core/testSetup';
import { BROWSERS, getBrowserApp, isSupportedBrowser } from '../src/browsers.js';
import { getConfiguredBrowser } from '../src/configuredBrowser.js';

describe('browsers', () => {
  const $$ = new TestContext();

  describe('isSupportedBrowser', () => {
    it('accepts the supported browsers', () => {
      expect(BROWSERS).to.deep.equal(['chrome', 'edge', 'firefox', 'brave', 'safari']);
      BROWSERS.forEach((b) => expect(isSupportedBrowser(b)).to.be.true);
    });

    it('rejects anything else', () => {
      ['netscape', 'browser', 'browserPrivate', '', undefined, 1].forEach(
        (v) => expect(isSupportedBrowser(v), String(v)).to.be.false
      );
    });
  });

  describe('getBrowserApp', () => {
    it('resolves brave through the open package', () => {
      expect(getBrowserApp('brave')).to.equal(apps.brave);
    });

    it('throws a clear error for Safari outside macOS', function () {
      if (process.platform === 'darwin') this.skip();
      expect(() => getBrowserApp('safari')).to.throw(/isn't supported on this platform/);
    });
  });

  describe('getConfiguredBrowser', () => {
    beforeEach(() => {
      delete process.env.SF_ORG_BROWSER;
    });

    afterEach(() => {
      delete process.env.SF_ORG_BROWSER;
    });

    it('returns undefined when unset', async () => {
      expect(await getConfiguredBrowser()).to.be.undefined;
    });

    it('reads the config value', async () => {
      await $$.stubConfig({ 'org-browser': 'brave' });
      expect(await getConfiguredBrowser()).to.equal('brave');
    });

    it('lets the environment variable win', async () => {
      await $$.stubConfig({ 'org-browser': 'brave' });
      process.env.SF_ORG_BROWSER = 'edge';
      expect(await getConfiguredBrowser()).to.equal('edge');
    });

    it('warns and returns undefined for unsupported values', async () => {
      await $$.stubConfig({ 'org-browser': 'netscape' });
      const warnings: string[] = [];
      expect(await getConfiguredBrowser((m) => warnings.push(m))).to.be.undefined;
      expect(warnings).to.have.lengthOf(1);
      expect(warnings[0]).to.include('netscape');
    });
  });
});
