import { describe, expect, it } from 'vitest';
import {
  ZPluginManifest,
  validatePluginJsonValue,
  isSensitiveScope,
  PLUGIN_PERMISSION_SCOPES,
  SENSITIVE_PLUGIN_SCOPES
} from '../src/validation/plugin';

describe('Plugin Manifest Schema (plugin.json v1)', () => {
  const validManifest = {
    manifestVersion: 1,
    id: 'com.classroomio.reading-time',
    name: 'Reading Time Estimator',
    version: '1.0.0',
    description: 'Displays estimated reading time for lesson articles.',
    publisher: 'classroomio',
    icon: {
      resource: 'assets/reading-time.svg'
    },
    engines: {
      classroomio: '>=2.0.0 <3.0.0',
      pluginApi: '2026-10-08'
    },
    runtime: {
      ui: {
        entrypoints: {
          sidebarWidget: 'dist/ui/widget.html'
        }
      }
    },
    permissions: {
      required: ['lesson.metadata:read']
    },
    contributes: {
      slots: [
        {
          id: 'reading-time-sidebar',
          target: 'course.sidebar',
          entrypoint: 'sidebarWidget'
        }
      ]
    },
    dataPolicy: {
      storesCustomerData: false,
      retentionAfterUninstallDays: 30
    }
  };

  it('validates a compliant manifest successfully', () => {
    const result = ZPluginManifest.safeParse(validManifest);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe('com.classroomio.reading-time');
      expect(result.data.version).toBe('1.0.0');
      expect(result.data.permissions.required).toEqual(['lesson.metadata:read']);
    }
  });

  it('validates manifest-declared structured values', () => {
    const schema = {
      type: 'object' as const,
      properties: {
        enabled: { type: 'boolean' as const },
        label: { type: 'string' as const, minLength: 3 }
      },
      required: ['enabled'],
      additionalProperties: false
    };

    expect(validatePluginJsonValue({ enabled: true, label: 'Ready' }, schema)).toBeNull();
    expect(validatePluginJsonValue({ label: 'Ready' }, schema)).toBe('$.enabled is required');
    expect(validatePluginJsonValue({ enabled: true, label: 'x' }, schema)).toBe('$.label is too short');
    expect(validatePluginJsonValue({ enabled: true, unknown: 'value' }, schema)).toBe('$.unknown is not allowed');
  });

  it('rejects remote backend and event subscription declarations', () => {
    const remoteAppManifest = {
      manifestVersion: 1,
      id: 'com.classroomio.certificate-studio',
      name: 'Certificate Studio',
      version: '2.1.0-beta.1',
      description: 'Design and manage custom organization certificates.',
      publisher: 'classroomio',
      engines: {
        classroomio: '>=2.0.0',
        pluginApi: '2026-10-08'
      },
      runtime: {
        ui: {
          entrypoints: {
            main: 'dist/ui/index.html',
            actionButton: 'dist/ui/button.html'
          }
        },
        backend: {
          type: 'remote',
          baseUrl: 'https://cert-studio.classroomio.com',
          webhookPath: '/webhooks/classroomio'
        }
      },
      permissions: {
        required: ['organization.profile:read', 'certificate.template:read', 'certificate.template:write'],
        optional: []
      },
      networkAccess: {
        allowedDomains: ['https://cert-studio.classroomio.com']
      },
      events: {
        subscriptions: ['organization.deleted']
      },
      contributes: {
        navigation: [
          {
            id: 'cert-studio-nav',
            title: 'Certificate Studio',
            location: 'organization.tools',
            page: 'cert-page'
          }
        ],
        pages: [
          {
            id: 'cert-page',
            entrypoint: 'main'
          }
        ],
        actions: [
          {
            id: 'cert-action',
            target: 'certificate.actions',
            entrypoint: 'actionButton'
          }
        ]
      },
      dataPolicy: {
        storesCustomerData: true,
        retentionAfterUninstallDays: 30,
        privacyPolicyUrl: 'https://classroomio.com/privacy'
      }
    };

    const result = ZPluginManifest.safeParse(remoteAppManifest);
    expect(result.success).toBe(false);
  });

  it('rejects manifest with non-SemVer version', () => {
    const invalid = {
      ...validManifest,
      version: 'v1.0.0'
    };
    const result = ZPluginManifest.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects manifest with non-reverse-domain id', () => {
    const invalid = {
      ...validManifest,
      id: 'reading_time_widget'
    };
    const result = ZPluginManifest.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects path traversal in entrypoints', () => {
    const invalid = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            sidebarWidget: '../etc/passwd'
          }
        }
      }
    };
    const result = ZPluginManifest.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects absolute paths in entrypoints', () => {
    const invalid = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            sidebarWidget: '/dist/ui/widget.html'
          }
        }
      }
    };
    const result = ZPluginManifest.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('allows packaged plugin icon assets and rejects unsafe or unsupported icon paths', () => {
    expect(ZPluginManifest.safeParse(validManifest).success).toBe(true);

    const traversalIcon = {
      ...validManifest,
      icon: { resource: '../assets/icon.svg' }
    };
    expect(ZPluginManifest.safeParse(traversalIcon).success).toBe(false);

    const unsupportedIcon = {
      ...validManifest,
      icon: { resource: 'assets/icon.html' }
    };
    expect(ZPluginManifest.safeParse(unsupportedIcon).success).toBe(false);
  });

  it('rejects contributes referencing undeclared entrypoints', () => {
    const invalid = {
      ...validManifest,
      contributes: {
        slots: [
          {
            id: 'reading-time-sidebar',
            target: 'course.sidebar',
            entrypoint: 'unregisteredEntrypoint'
          }
        ]
      }
    };
    const result = ZPluginManifest.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects navigation contributions that reference an undeclared page', () => {
    const invalid = {
      ...validManifest,
      contributes: {
        navigation: [
          {
            id: 'missing-page-navigation',
            title: 'Missing page',
            location: 'organization.navigation',
            page: 'missing-page'
          }
        ]
      }
    };

    expect(ZPluginManifest.safeParse(invalid).success).toBe(false);
  });

  it.each(['course.navigation', 'lms.navigation'] as const)(
    'allows %s contributions that reference a declared page',
    (location) => {
      const manifest = {
        ...validManifest,
        runtime: {
          ui: {
            entrypoints: {
              courseDashboard: 'dist/ui/course-dashboard.html'
            }
          }
        },
        contributes: {
          pages: [
            {
              id: 'course-dashboard',
              entrypoint: 'courseDashboard',
              title: 'Course dashboard'
            }
          ],
          navigation: [
            {
              id: 'course-dashboard-navigation',
              title: 'Course dashboard',
              location,
              page: 'course-dashboard'
            }
          ]
        }
      };

      const result = ZPluginManifest.safeParse(manifest);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.contributes.navigation[0]?.location).toBe(location);
      }
    }
  );

  it('rejects storesCustomerData without privacyPolicyUrl', () => {
    const invalid = {
      ...validManifest,
      dataPolicy: {
        storesCustomerData: true,
        retentionAfterUninstallDays: 30
      }
    };
    const result = ZPluginManifest.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects manifest attempting to assert platform privilege (firstParty, official, trusted, builtin)', () => {
    const privilegedManifest = {
      ...validManifest,
      firstParty: true
    };
    const result = ZPluginManifest.safeParse(privilegedManifest);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/firstParty/);
    }

    const officialManifest = {
      ...validManifest,
      official: true
    };
    const officialResult = ZPluginManifest.safeParse(officialManifest);
    expect(officialResult.success).toBe(false);
  });

  it('correctly identifies sensitive permissions', () => {
    expect(isSensitiveScope('learner.profile:read')).toBe(true);
    expect(isSensitiveScope('course.metadata:write')).toBe(true);
    expect(isSensitiveScope('organization.members:read')).toBe(true);
    expect(isSensitiveScope('organization.profile:read')).toBe(false);
    expect(isSensitiveScope('lesson.metadata:read')).toBe(false);
  });

  it('all sensitive scopes are contained within main permissions list', () => {
    for (const scope of SENSITIVE_PLUGIN_SCOPES) {
      expect(PLUGIN_PERMISSION_SCOPES).toContain(scope);
    }
  });

  it('validates reading-time reference plugin manifest from disk', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const manifestPath = path.resolve(__dirname, './fixtures/plugins/reading-time.json');
    const manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    const result = ZPluginManifest.safeParse(manifestContent);
    expect(result.success).toBe(true);
  });

  it('validates lesson acknowledgment permissions and data policy from disk', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const manifestPath = path.resolve(__dirname, './fixtures/plugins/lesson-acknowledgment.json');
    const manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    const result = ZPluginManifest.safeParse(manifestContent);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.permissions.required).toEqual(['plugin.storage:read', 'plugin.storage:write']);
      expect(result.data.dataPolicy.storesCustomerData).toBe(true);
    }
  });

  it('validates the official LinkedIn host-rendered action plugin manifest from disk', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const manifestPath = path.resolve(__dirname, './fixtures/plugins/linkedin-sharing.json');
    const manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    const result = ZPluginManifest.safeParse(manifestContent);
    expect(result.success).toBe(true);
    if (result.success) {
      const [action] = result.data.contributes.actions;

      expect(result.data.permissions.required).toEqual([]);
      expect(result.data.dataPolicy.storesCustomerData).toBe(false);
      expect(result.data.networkAccess.allowedDomains).toEqual(['https://www.linkedin.com']);
      expect(action.renderMode).toBe('host');
      expect(action.actionType).toBe('openUrl');
      expect(action.urlTemplate).toBe('https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME');
    }
  });

  it('rejects unsafe or incomplete host-rendered URL actions', () => {
    const unsafeActionManifest = {
      ...validManifest,
      contributes: {
        actions: [
          {
            id: 'unsafe-action',
            target: 'certificate.actions',
            renderMode: 'host',
            actionType: 'openUrl',
            urlTemplate: 'javascript:alert(1)'
          }
        ]
      }
    };
    const missingUrlManifest = {
      ...validManifest,
      contributes: {
        actions: [
          {
            id: 'missing-url-action',
            target: 'certificate.actions',
            renderMode: 'host',
            actionType: 'openUrl'
          }
        ]
      }
    };

    expect(ZPluginManifest.safeParse(unsafeActionManifest).success).toBe(false);
    expect(ZPluginManifest.safeParse(missingUrlManifest).success).toBe(false);
  });

  it('rejects a URL action whose origin is not declared', () => {
    const undeclaredUrlManifest = {
      ...validManifest,
      contributes: {
        actions: [
          {
            id: 'undeclared-url-action',
            target: 'certificate.actions',
            renderMode: 'host',
            actionType: 'openUrl',
            urlTemplate: 'https://example.com/action'
          }
        ]
      }
    };

    expect(ZPluginManifest.safeParse(undeclaredUrlManifest).success).toBe(false);
  });

  it('validates announcement-banner plugin manifest from disk', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const manifestPath = path.resolve(__dirname, './fixtures/plugins/announcement-banner.json');
    const manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    const result = ZPluginManifest.safeParse(manifestContent);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.permissions.required).toContain('course.metadata:read');
      expect(result.data.contributes.navigation[0]?.location).toBe('organization.navigation');
    }
  });

  it('validates object-based entrypoints with explicit renderMode and resource', () => {
    const manifestWithObjectEntrypoints = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            sidebarWidget: {
              renderMode: 'custom',
              resource: 'dist/ui/widget.html'
            }
          }
        }
      }
    };
    const result = ZPluginManifest.safeParse(manifestWithObjectEntrypoints);
    expect(result.success).toBe(true);
  });

  it('rejects headless event-only plugins', () => {
    const headlessManifest = {
      manifestVersion: 1,
      id: 'com.classroomio.webhook-sync',
      name: 'Webhook Event Forwarder',
      version: '1.0.0',
      description: 'Headless plugin that subscribes to course events and forwards to external webhook.',
      publisher: 'classroomio',
      engines: {
        classroomio: '>=2.0.0',
        pluginApi: '2026-10-08'
      },
      events: {
        subscriptions: ['course.completed.v1']
      },
      permissions: {
        required: ['course.metadata:read']
      },
      dataPolicy: {
        storesCustomerData: false,
        retentionAfterUninstallDays: 30
      }
    };
    const result = ZPluginManifest.safeParse(headlessManifest);
    expect(result.success).toBe(false);
  });

  it('rejects host-rendered slot declarations without an entrypoint', () => {
    const hostSlotManifest = {
      ...validManifest,
      contributes: {
        slots: [
          {
            id: 'reading-time-host-badge',
            target: 'lesson.after',
            renderMode: 'host',
            title: 'Reading Time'
          }
        ]
      }
    };
    const result = ZPluginManifest.safeParse(hostSlotManifest);
    expect(result.success).toBe(false);
  });

  it('rejects unknown top-level fields (fails closed)', () => {
    const invalidManifest = {
      ...validManifest,
      unknownField: 'unsupported'
    };
    const result = ZPluginManifest.safeParse(invalidManifest);
    expect(result.success).toBe(false);
  });

  it('accepts custom metadata under extensions namespace', () => {
    const manifestWithExtensions = {
      ...validManifest,
      extensions: {
        'com.example.custom': { key: 'value', count: 42 }
      }
    };
    const result = ZPluginManifest.safeParse(manifestWithExtensions);
    expect(result.success).toBe(true);
  });

  it('validates landing.templates slot contribution with declared templates metadata', () => {
    const landingTemplatesManifest = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            sidebarWidget: 'dist/ui/widget.html',
            publicRenderer: 'dist/ui/render.html'
          }
        }
      },
      contributes: {
        slots: [
          {
            id: 'landing-templates-picker',
            target: 'landing.templates',
            renderMode: 'custom',
            pickerEntrypoint: 'sidebarWidget',
            publicRendererEntrypoint: 'publicRenderer',
            publicViewModelVersion: 1,
            title: 'Creative Landing Page Templates',
            templates: [
              {
                id: 'neo-brutalism',
                name: 'Neo-Brutalism',
                description: 'High-contrast, bold outlines, hard drop shadows.',
                thumbnail: 'assets/thumbnails/neo-brutalism.png'
              },
              {
                id: 'midnight-aurora',
                name: 'Midnight Aurora',
                description: 'Obsidian dark mode, mesh gradients, glassmorphism.',
                thumbnail: 'assets/thumbnails/midnight-aurora.png'
              }
            ]
          }
        ]
      }
    };

    const result = ZPluginManifest.safeParse(landingTemplatesManifest);
    expect(result.success).toBe(true);
  });

  it('rejects landing.templates without explicit picker and public renderer entrypoints', () => {
    const invalidLandingTemplatesManifest = {
      ...validManifest,
      contributes: {
        slots: [
          {
            id: 'landing-templates-picker',
            target: 'landing.templates',
            renderMode: 'custom',
            entrypoint: 'sidebarWidget',
            templates: [
              {
                id: 'neo-brutalism',
                name: 'Neo-Brutalism',
                thumbnail: 'assets/thumbnails/neo-brutalism.png'
              }
            ]
          }
        ]
      }
    };

    expect(ZPluginManifest.safeParse(invalidLandingTemplatesManifest).success).toBe(false);
  });

  it('validates a questionTypes contribution with valid entrypoints and schemas', () => {
    const questionPluginManifest = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            questionEditor: 'dist/editor.html',
            questionWidget: 'dist/widget.html',
            questionReview: 'dist/review.html',
            questionSubmission: 'dist/submission.html'
          }
        }
      },
      contributes: {
        questionTypes: [
          {
            id: 'python-runner',
            title: 'Python Code Runner',
            description: 'Interactive Python code runner with automated unit tests',
            entrypoints: {
              edit: 'questionEditor',
              take: 'questionWidget',
              preview: 'questionWidget',
              review: 'questionReview',
              submission: 'questionSubmission'
            },
            icon: {
              resource: 'assets/python.svg'
            },
            answerSchema: {
              type: 'object',
              properties: {
                code: { type: 'string', maxLength: 10000 }
              },
              required: ['code'],
              additionalProperties: false
            },
            publicConfigSchema: {
              type: 'object',
              properties: {
                starterCode: { type: 'string' }
              }
            },
            grading: {
              strategy: 'platform-code-runner',
              supportsPartialCredit: true
            }
          }
        ]
      }
    };

    const result = ZPluginManifest.safeParse(questionPluginManifest);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.contributes.questionTypes).toHaveLength(1);
      expect(result.data.contributes.questionTypes[0].id).toBe('python-runner');
      expect(result.data.contributes.questionTypes[0].grading.strategy).toBe('platform-code-runner');
    }
  });

  it('rejects questionTypes with duplicate ids', () => {
    const duplicateManifest = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            editor: 'dist/editor.html',
            widget: 'dist/widget.html'
          }
        }
      },
      contributes: {
        questionTypes: [
          {
            id: 'my-question',
            title: 'Question 1',
            entrypoints: { edit: 'editor', take: 'widget', preview: 'widget' }
          },
          {
            id: 'my-question',
            title: 'Question 2',
            entrypoints: { edit: 'editor', take: 'widget', preview: 'widget' }
          }
        ]
      }
    };

    const result = ZPluginManifest.safeParse(duplicateManifest);
    expect(result.success).toBe(false);
  });

  it('rejects questionTypes referencing undeclared entrypoints', () => {
    const undeclaredManifest = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            editor: 'dist/editor.html'
          }
        }
      },
      contributes: {
        questionTypes: [
          {
            id: 'math-question',
            title: 'Math Question',
            entrypoints: { edit: 'editor', take: 'missingWidget', preview: 'editor' }
          }
        ]
      }
    };

    const result = ZPluginManifest.safeParse(undeclaredManifest);
    expect(result.success).toBe(false);
  });

  it('rejects ReDoS-prone regex patterns in settings or storage JSON schemas', () => {
    const redosManifest = {
      ...validManifest,
      settings: {
        schema: {
          type: 'object',
          properties: {
            filter: { type: 'string', pattern: '^(a+)+$' }
          }
        }
      }
    };

    const result = ZPluginManifest.safeParse(redosManifest);
    expect(result.success).toBe(false);
  });

  it('validates Tier 2 slot targets and generalized openModal/openDrawer/openUrl actions', () => {
    const extendedManifest = {
      ...validManifest,
      runtime: {
        ui: {
          entrypoints: {
            widget: 'dist/widget.html',
            modalView: 'dist/modal.html',
            drawerView: 'dist/drawer.html'
          }
        }
      },
      networkAccess: {
        allowedDomains: ['https://tools.example.com']
      },
      contributes: {
        slots: [
          { id: 'org-dash', target: 'org.dashboard.widgets', entrypoint: 'widget' },
          { id: 'course-cfg', target: 'course.settings', entrypoint: 'widget' },
          { id: 'sub-aside', target: 'submission.review.aside', entrypoint: 'widget' }
        ],
        actions: [
          {
            id: 'course-modal',
            target: 'course.actions',
            label: 'Inspect Course',
            actionType: 'openModal',
            entrypoint: 'modalView',
            modalTitle: 'Course Inspector',
            modalSize: 'lg'
          },
          {
            id: 'lesson-drawer',
            target: 'lesson.actions',
            label: 'Lesson Notes',
            actionType: 'openDrawer',
            entrypoint: 'drawerView',
            modalTitle: 'Notes',
            drawerSide: 'right'
          },
          {
            id: 'submission-url',
            target: 'submission.actions',
            label: 'External Check',
            actionType: 'openUrl',
            urlTemplate: 'https://tools.example.com/check?id={submissionId}'
          }
        ]
      }
    };

    expect(ZPluginManifest.safeParse(extendedManifest).success).toBe(true);

    const missingModalEntrypoint = {
      ...extendedManifest,
      contributes: {
        actions: [
          {
            id: 'bad-modal',
            target: 'course.actions',
            label: 'Broken Modal',
            actionType: 'openModal',
            entrypoint: 'undeclared'
          }
        ]
      }
    };
    expect(ZPluginManifest.safeParse(missingModalEntrypoint).success).toBe(false);

    const mixedUrlModal = {
      ...extendedManifest,
      contributes: {
        actions: [
          {
            id: 'mixed-modal',
            target: 'course.actions',
            label: 'Mixed',
            actionType: 'openModal',
            entrypoint: 'modalView',
            urlTemplate: 'https://tools.example.com/ignored'
          }
        ]
      }
    };
    expect(ZPluginManifest.safeParse(mixedUrlModal).success).toBe(false);
  });
});
