import path from 'node:path';

const packagesRoot = path.resolve(__dirname, '../../packages');
const workspacePackages = [
  'activity-packages',
  'ai-assistant',
  'certificates',
  'core',
  'db',
  'email',
  'jobs',
  'question-types',
  'tracking',
  'utils'
];

export const workspaceAliases = workspacePackages.flatMap((name) => {
  const sourceRoot = path.join(packagesRoot, name, 'src');

  return [
    { find: new RegExp(`^@cio/${name}$`), replacement: path.join(sourceRoot, 'index.ts') },
    { find: new RegExp(`^@cio/${name}/(.*)$`), replacement: `${sourceRoot}/$1` }
  ];
});

export const apiAliases = [
  { find: '@api', replacement: path.resolve(__dirname, 'src') },
  ...workspaceAliases,
  { find: /^@db\/(.*)$/, replacement: path.join(packagesRoot, 'db/src') + '/$1' }
];
