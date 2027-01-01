/**
 * Stops a duplicated preview environment from auto-deploying the base branch.
 *
 * `railway environment new --duplicate` also copies the base environment's deployment
 * triggers, so a merge to `main` would replace the previewed branch with `main`.
 * `railway service source disconnect` is not used: it disconnects the service in every
 * environment, staging included.
 *
 * Required env: RAILWAY_PROJECT_ID, BASE_ENV, ENV_NAME, APP_SERVICES (space-separated).
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const PROJECT_QUERY = `query ($projectId: String!) {
  project(id: $projectId) {
    environments(first: 500) { edges { node { id name } } }
    services(first: 500) { edges { node { id name } } }
  }
}`;

const TRIGGERS_QUERY = `query ($projectId: String!, $environmentId: String!, $serviceId: String!) {
  deploymentTriggers(projectId: $projectId, environmentId: $environmentId, serviceId: $serviceId, first: 50) {
    edges { node { id environmentId branch } }
  }
}`;

const DELETE_TRIGGER = `mutation ($id: String!) { deploymentTriggerDelete(id: $id) }`;

function railwayApi(query, variables) {
  const output = execFileSync('railway', ['api', query, '--variables', JSON.stringify(variables)], {
    encoding: 'utf8'
  });
  const { data, errors } = JSON.parse(output);
  if (errors?.length) throw new Error(errors.map((error) => error.message).join('; '));

  return data;
}

const nodes = (connection) => connection.edges.map((edge) => edge.node);

function findId(items, name, kind) {
  const matches = items.filter((item) => item.name === name);
  if (matches.length !== 1) throw new Error(`Expected one ${kind} named "${name}", found ${matches.length}.`);

  return matches[0].id;
}

export function detachPreview({ projectId, baseEnv, envName, services }, api = railwayApi) {
  if (!projectId || !baseEnv || !envName || services.length === 0) {
    throw new Error('RAILWAY_PROJECT_ID, BASE_ENV, ENV_NAME and APP_SERVICES are required.');
  }
  if (envName === baseEnv) throw new Error(`Refusing to detach the base environment "${baseEnv}".`);

  const { project } = api(PROJECT_QUERY, { projectId });
  const environmentId = findId(nodes(project.environments), envName, 'environment');
  const removed = [];

  for (const service of services) {
    const serviceId = findId(nodes(project.services), service, 'service');
    const triggers = () => nodes(api(TRIGGERS_QUERY, { projectId, environmentId, serviceId }).deploymentTriggers);

    for (const trigger of triggers()) {
      if (trigger.environmentId !== environmentId) {
        throw new Error(`Trigger ${trigger.id} does not belong to "${envName}".`);
      }

      api(DELETE_TRIGGER, { id: trigger.id });
      removed.push({ service, branch: trigger.branch });
    }

    if (triggers().length > 0) throw new Error(`${service} still auto-deploys in "${envName}".`);
  }

  return removed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const services = (process.env.APP_SERVICES ?? '').split(' ').filter(Boolean);

  try {
    const removed = detachPreview({
      projectId: process.env.RAILWAY_PROJECT_ID,
      baseEnv: process.env.BASE_ENV,
      envName: process.env.ENV_NAME,
      services
    });

    for (const { service, branch } of removed) console.log(`${service} no longer auto-deploys from ${branch}.`);
    if (removed.length === 0) console.log('No auto-deploy triggers to remove.');
  } catch (error) {
    console.error(`::error::Could not stop this preview from following the base branch: ${error.message}`);
    process.exitCode = 1;
  }
}
