/** Run with: node --test .github/scripts/test-railway-preview-detach.mjs */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detachPreview } from './railway-preview-detach.mjs';

const edges = (items) => ({ edges: items.map((node) => ({ node })) });

function fakeRailway({ deleteWorks = true, misfiled = false } = {}) {
  let triggers = [
    { id: 'staging-api', environmentId: 'env-staging', serviceId: 'svc-api', branch: 'main' },
    { id: 'preview-api', environmentId: 'env-preview', serviceId: 'svc-api', branch: 'main' },
    { id: 'preview-jobs', environmentId: 'env-preview', serviceId: 'svc-jobs', branch: 'main' }
  ];

  const api = (query, variables) => {
    if (query.includes('deploymentTriggerDelete')) {
      if (deleteWorks) triggers = triggers.filter((trigger) => trigger.id !== variables.id);
      return { deploymentTriggerDelete: true };
    }
    if (query.includes('deploymentTriggers')) {
      const serviceTriggers = triggers.filter(
        (trigger) =>
          trigger.serviceId === variables.serviceId &&
          (misfiled || trigger.environmentId === variables.environmentId)
      );
      const deploymentTriggers = edges(serviceTriggers);

      return { deploymentTriggers };
    }

    return {
      project: {
        environments: edges([
          { id: 'env-staging', name: 'staging' },
          { id: 'env-preview', name: 'pr-one' }
        ]),
        services: edges([
          { id: 'svc-api', name: 'cio-api' },
          { id: 'svc-jobs', name: 'cio-jobs' }
        ])
      }
    };
  };

  return { api, remaining: () => triggers.map((trigger) => trigger.id) };
}

const input = { projectId: 'project', baseEnv: 'staging', envName: 'pr-one', services: ['cio-api', 'cio-jobs'] };

test('removes only the preview triggers and leaves staging alone', () => {
  const railway = fakeRailway();

  assert.equal(detachPreview(input, railway.api).length, 2);
  assert.deepEqual(railway.remaining(), ['staging-api']);
  assert.deepEqual(detachPreview(input, railway.api), []);
});

test('refuses to touch the base environment', () => {
  const railway = fakeRailway();

  assert.throws(() => detachPreview({ ...input, envName: 'staging' }, railway.api), /Refusing/);
  assert.equal(railway.remaining().length, 3);
});

test('refuses a trigger that belongs to another environment', () => {
  const railway = fakeRailway({ misfiled: true });

  assert.throws(() => detachPreview(input, railway.api), /does not belong/);
  assert.ok(railway.remaining().includes('staging-api'));
});

test('fails when the environment or a service is missing, or a trigger survives', () => {
  assert.throws(() => detachPreview({ ...input, envName: 'pr-two' }, fakeRailway().api), /environment named "pr-two"/);
  assert.throws(() => detachPreview({ ...input, services: ['nope'] }, fakeRailway().api), /service named "nope"/);
  assert.throws(() => detachPreview(input, fakeRailway({ deleteWorks: false }).api), /still auto-deploys/);
});
