import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClassroomIOClient } from '../src/client/client';
import {
  BRIDGE_MAX_REQUEST_BYTES,
  DEFAULT_DARK_THEME_V1,
  DEFAULT_LIGHT_THEME_V1,
  isValidBridgeRpcPayload,
  type PluginContext
} from '../src/bridge/protocol';
import { PluginBridgeHost } from '../src/host/bridge-host';

function createMockWindow() {
  const listeners = new Set<(event: MessageEvent) => void>();
  return {
    parent: null as unknown as Window,
    addEventListener(type: string, listener: (event: MessageEvent) => void) {
      if (type === 'message') listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: MessageEvent) => void) {
      if (type === 'message') listeners.delete(listener);
    },
    dispatchMessage(data: unknown, source: unknown, ports: MessagePort[] = []) {
      const event = { data, source, ports } as unknown as MessageEvent;
      for (const listener of [...listeners]) {
        listener(event);
      }
    }
  };
}

describe('MessageChannel UI host bridge', () => {
  const mockContext: PluginContext = {
    installationId: 'inst_123',
    pluginId: 'com.example.plugin',
    version: '1.0.0',
    surface: {
      target: 'lesson.after'
    }
  };

  it('exposes only generic host capabilities', async () => {
    const channel = new MessageChannel();
    const calls: string[] = [];
    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: mockContext,
      handlers: {
        onToast: async ({ message }) => {
          calls.push(`toast:${message}`);
        },
        onResize: async ({ height }) => {
          calls.push(`resize:${height}`);
        },
        onNavigate: async ({ href }) => {
          calls.push(`navigate:${href}`);
        },
        onSetDirty: async ({ dirty }) => {
          calls.push(`dirty:${dirty}`);
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, mockContext);

    await expect(client.context.get()).resolves.toEqual(mockContext);
    await client.ui.toast({ message: 'Saved', variant: 'success' });
    await client.ui.resize(72);
    await client.navigation.open('/courses/course-1');
    await client.ui.setDirty(true);

    expect(calls).toEqual(['toast:Saved', 'resize:72', 'navigate:/courses/course-1', 'dirty:true']);

    client.destroy();
    host.destroy();
  });

  it('serializes proxy-backed context before posting it to a plugin', async () => {
    const channel = new MessageChannel();
    const selectedTemplateDocument = new Proxy({ templateId: 'modular', accentColor: '#d4a017' }, {});
    const context: PluginContext = {
      ...mockContext,
      surface: {
        target: 'certificate.templates',
        resource: {
          type: 'course',
          id: 'course-1',
          selectedTemplateDocument
        }
      }
    };
    const contextMessage = new Promise<MessageEvent['data']>((resolve) => {
      channel.port2.onmessage = (event) => resolve(event.data);
    });
    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context,
      handlers: {}
    });

    host.attachPort(channel.port1);

    await expect(contextMessage).resolves.toMatchObject({
      type: 'CIO_BRIDGE_CONTEXT_INIT',
      context
    });

    channel.port2.close();
    host.destroy();
  });

  it('reads and writes client preferences', async () => {
    const channel = new MessageChannel();
    const stored = new Map<string, unknown>();
    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: mockContext,
      handlers: {
        onPreferenceGet: async ({ key, namespace }) => {
          return stored.get(`${namespace || 'default'}:${key}`) ?? null;
        },
        onPreferenceSet: async ({ key, value, namespace }) => {
          stored.set(`${namespace || 'default'}:${key}`, value);
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, mockContext);

    await client.preferences.set('sidebar-open', true, 'ui');
    await expect(client.preferences.get('sidebar-open', 'ui')).resolves.toBe(true);

    client.destroy();
    host.destroy();
  });

  it('validates the published typed data capabilities', () => {
    expect(isValidBridgeRpcPayload('lessons:get', { id: 'lesson_123' })).toBe(true);
    expect(isValidBridgeRpcPayload('courses:list', {})).toBe(true);
    expect(isValidBridgeRpcPayload('storage:get', { namespace: 'settings', key: 'theme' })).toBe(false);
    expect(isValidBridgeRpcPayload('lessons:get', {})).toBe(false);
    expect(isValidBridgeRpcPayload('progress:setCompletion', { lessonId: 'lesson_123', isComplete: true })).toBe(true);
    expect(isValidBridgeRpcPayload('organization:listMembers', { role: 'student', limit: 20 })).toBe(true);
    expect(isValidBridgeRpcPayload('courses:listEnrollments', { courseId: 'course_123' })).toBe(true);
    expect(isValidBridgeRpcPayload('courses:listEnrollments', {})).toBe(false);
    expect(isValidBridgeRpcPayload('submissions:list', { courseId: 'course_123' })).toBe(true);
    expect(isValidBridgeRpcPayload('cohorts:listMembers', { cohortId: 'cohort_123' })).toBe(true);
    expect(isValidBridgeRpcPayload('analytics:getSummary', { courseId: 'course_123' })).toBe(true);
  });

  it('exchanges theme state and notifies the plugin when it changes', async () => {
    const channel = new MessageChannel();
    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: mockContext,
      theme: DEFAULT_LIGHT_THEME_V1,
      handlers: {}
    });
    const client = new ClassroomIOClient();
    let colorScheme: string | null = null;
    const unsubscribe = client.theme.onChange((theme) => {
      colorScheme = theme.colorScheme;
    });

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, mockContext, DEFAULT_LIGHT_THEME_V1);
    host.setTheme(DEFAULT_DARK_THEME_V1);
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(colorScheme).toBe('dark');
    expect(client.theme.current().colorScheme).toBe('dark');

    unsubscribe();
    client.destroy();
    host.destroy();
  });

  it('dispatches typed course and storage calls', async () => {
    const channel = new MessageChannel();
    let courseListingRequested = false;
    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: mockContext,
      handlers: {
        onStorageGet: async ({ key }) => (key === 'setting' ? 'dark' : null),
        onStorageSet: async () => {},
        onDataRequest: async (action) => {
          if (action === 'courses:list') {
            courseListingRequested = true;
            return { items: [], nextCursor: null };
          }

          return null;
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, mockContext);

    const result = await client.courses.list();
    expect(result).toEqual({ items: [], nextCursor: null });
    expect(courseListingRequested).toBe(true);

    await expect(client.storage.get('setting')).resolves.toBe('dark');

    client.destroy();
    host.destroy();
  });

  it('dispatches member, enrollment, submission, grade, cohort, and analytics calls', async () => {
    const channel = new MessageChannel();
    const requests: Array<{ action: string; payload: Record<string, unknown> }> = [];
    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: mockContext,
      handlers: {
        onDataRequest: async (action, payload) => {
          requests.push({ action, payload });
          if (action.endsWith(':list') || action.endsWith('Members') || action.endsWith('Enrollments')) {
            return { items: [], nextCursor: null };
          }

          return { id: payload.id ?? null };
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, mockContext);

    await client.organization.listMembers({ role: 'student' });
    await client.courses.listEnrollments('course_123');
    await client.submissions.list({ exerciseId: 'exercise_123' });
    await client.submissions.get('submission_123');
    await client.grades.list({ courseId: 'course_123' });
    await client.grades.get('submission_123');
    await client.cohorts.list();
    await client.cohorts.get('cohort_123');
    await client.cohorts.listMembers('cohort_123');
    await client.analytics.getSummary({ courseId: 'course_123' });

    expect(requests).toEqual([
      { action: 'organization:listMembers', payload: { role: 'student' } },
      { action: 'courses:listEnrollments', payload: { courseId: 'course_123' } },
      { action: 'submissions:list', payload: { exerciseId: 'exercise_123' } },
      { action: 'submissions:get', payload: { id: 'submission_123' } },
      { action: 'grades:list', payload: { courseId: 'course_123' } },
      { action: 'grades:get', payload: { id: 'submission_123' } },
      { action: 'cohorts:list', payload: {} },
      { action: 'cohorts:get', payload: { id: 'cohort_123' } },
      { action: 'cohorts:listMembers', payload: { cohortId: 'cohort_123' } },
      { action: 'analytics:getSummary', payload: { courseId: 'course_123' } }
    ]);

    client.destroy();
    host.destroy();
  });

  it('handles exercise.question bridge RPCs and context in take mode', async () => {
    const channel = new MessageChannel();
    let receivedAnswer: unknown = null;
    let resizedHeight: number | null = null;

    const questionContext: PluginContext = {
      installationId: 'inst_123',
      pluginId: 'com.example.code-runner',
      version: '1.0.0',
      actor: { role: 'learner' },
      surface: {
        target: 'exercise.question',
        resource: {
          type: 'question',
          id: 'q_456',
          questionId: 'q_456',
          mode: 'take',
          publicConfig: { starterCode: 'print("hello")' },
          currentAnswer: { code: 'print("hi")' },
          readOnly: false,
          points: 10
        }
      }
    };

    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: questionContext,
      handlers: {
        onQuestionSetAnswer: async ({ value }) => {
          receivedAnswer = value;
        },
        onQuestionResize: async ({ height }) => {
          resizedHeight = height;
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, questionContext);

    const ctx = await client.exercise.getContext();
    expect(ctx.mode).toBe('take');
    expect(ctx.questionId).toBe('q_456');
    expect(ctx.publicConfig).toEqual({ starterCode: 'print("hello")' });
    expect(ctx.currentAnswer).toEqual({ code: 'print("hi")' });
    expect(ctx.readOnly).toBe(false);
    expect(ctx.points).toBe(10);

    await client.exercise.setAnswer({ code: 'print("solved")' });
    expect(receivedAnswer).toEqual({ code: 'print("solved")' });

    await client.exercise.resize(350);
    expect(resizedHeight).toBe(350);

    // Learner cannot update config
    await expect(client.exercise.updatePublicConfig({ test: 123 })).rejects.toThrow(
      'Only authoring roles can update question configuration'
    );

    client.destroy();
    host.destroy();
  });

  it('allows author to update config in edit mode and blocks answers in read-only mode', async () => {
    const channel = new MessageChannel();
    let updatedPublic: unknown = null;
    let updatedAuthor: unknown = null;

    const editContext: PluginContext = {
      installationId: 'inst_123',
      pluginId: 'com.example.code-runner',
      version: '1.0.0',
      actor: { role: 'admin' },
      surface: {
        target: 'exercise.question',
        resource: {
          type: 'question',
          id: 'q_456',
          mode: 'edit',
          publicConfig: { starterCode: 'print()' },
          authorConfig: { hiddenTests: [] },
          readOnly: false
        }
      }
    };

    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: editContext,
      handlers: {
        onQuestionUpdatePublicConfig: async ({ value }) => {
          updatedPublic = value;
        },
        onQuestionUpdateAuthorConfig: async ({ value }) => {
          updatedAuthor = value;
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, editContext);

    await client.exercise.updatePublicConfig({ starterCode: 'def main(): pass' });
    expect(updatedPublic).toEqual({ starterCode: 'def main(): pass' });

    await client.exercise.updateAuthorConfig({ hiddenTests: [{ input: '1', output: '2' }] });
    expect(updatedAuthor).toEqual({ hiddenTests: [{ input: '1', output: '2' }] });

    client.destroy();
    host.destroy();

    // Now test read-only mode blocks setAnswer
    const readOnlyChannel = new MessageChannel();
    const readOnlyContext: PluginContext = {
      ...editContext,
      surface: {
        target: 'exercise.question',
        resource: {
          type: 'question',
          id: 'q_456',
          mode: 'review',
          readOnly: true
        }
      }
    };

    const roHost = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: readOnlyContext,
      handlers: {}
    });
    const roClient = new ClassroomIOClient();

    roHost.attachPort(readOnlyChannel.port1);
    roClient.attachPort(readOnlyChannel.port2, readOnlyContext);

    await expect(roClient.exercise.setAnswer({ code: 'hack' })).rejects.toThrow('Cannot set answer in read-only mode');

    roClient.destroy();
    roHost.destroy();
  });

  it('handles inline width resize and popover controls via UI bridge', async () => {
    const channel = new MessageChannel();
    const events: string[] = [];
    const topbarContext: PluginContext = {
      ...mockContext,
      surface: { target: 'topbar.actions' }
    };

    const host = new PluginBridgeHost({
      iframe: {} as HTMLIFrameElement,
      targetOrigin: 'https://plugin.example.com',
      context: topbarContext,
      handlers: {
        onResize: async ({ height, width }) => {
          events.push(`resize:${height}x${width ?? 'auto'}`);
        },
        onPopoverOpen: async () => {
          events.push('popover:open');
        },
        onPopoverClose: async () => {
          events.push('popover:close');
        },
        onPopoverToggle: async () => {
          events.push('popover:toggle');
        }
      }
    });
    const client = new ClassroomIOClient();

    host.attachPort(channel.port1);
    client.attachPort(channel.port2, topbarContext);

    await client.ui.resize(32, 96);
    await client.ui.openPopover();
    await client.ui.togglePopover();
    await client.ui.closePopover();

    expect(events).toEqual(['resize:32x96', 'popover:open', 'popover:toggle', 'popover:close']);

    client.destroy();
    host.destroy();
  });

  describe('ready handshake, settings, storage resource targeting, and payload limits', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('completes CIO_BRIDGE_READY handshake when client boots before and after iframe.onload', async () => {
      const hostWin = createMockWindow();
      const childWin = createMockWindow() as ReturnType<typeof createMockWindow> & {
        postMessage: (data: unknown, targetOrigin: string, transfer?: MessagePort[]) => void;
      };

      vi.stubGlobal('window', hostWin);

      (hostWin as unknown as { postMessage: unknown }).postMessage = (data: unknown) => {
        hostWin.dispatchMessage(data, childWin as unknown as Window);
      };
      childWin.parent = hostWin as unknown as Window;
      childWin.postMessage = (data: unknown, _origin: string, transfer: MessagePort[] = []) => {
        childWin.dispatchMessage(data, hostWin as unknown as Window, transfer);
      };

      const host = new PluginBridgeHost({
        iframe: { contentWindow: childWin as unknown as Window } as HTMLIFrameElement,
        targetOrigin: '*',
        context: mockContext,
        handlers: {}
      });

      const clientBeforeLoad = new ClassroomIOClient({ targetWindow: childWin as unknown as Window });
      await expect(clientBeforeLoad.context.get()).resolves.toEqual(mockContext);

      // Simulate iframe.onload firing right after early ready handshake completed; existing channel stays intact.
      host.startHandshake();
      await expect(clientBeforeLoad.capabilities.list()).resolves.toEqual([]);

      clientBeforeLoad.destroy();
      host.destroy();

      // Late client initialization after onload still receives handshake via CIO_BRIDGE_READY retry.
      const host2 = new PluginBridgeHost({
        iframe: { contentWindow: childWin as unknown as Window } as HTMLIFrameElement,
        targetOrigin: '*',
        context: mockContext,
        handlers: {}
      });
      host2.startHandshake();

      const lateClient = new ClassroomIOClient({ targetWindow: childWin as unknown as Window });
      await expect(lateClient.context.get()).resolves.toEqual(mockContext);

      lateClient.destroy();
      host2.destroy();
    });

    it('exposes client.settings.get() and forwards resourceType/resourceId and scopeId on storage calls', async () => {
      const channel = new MessageChannel();
      const seenPayloads: Array<{ op: string; payload: unknown }> = [];

      const host = new PluginBridgeHost({
        iframe: {} as HTMLIFrameElement,
        targetOrigin: 'https://plugin.example.com',
        context: mockContext,
        handlers: {
          onSettingsGet: async () => ({ bannerColor: 'blue', maxItems: 5 }),
          onStorageGet: async (payload) => {
            seenPayloads.push({ op: 'get', payload });
            return { ok: true };
          },
          onStorageSet: async (payload) => {
            seenPayloads.push({ op: 'set', payload });
            return { version: 2, schemaVersion: 1 };
          },
          onStorageList: async (payload) => {
            seenPayloads.push({ op: 'list', payload });
            return {
              items: [
                {
                  key: 'ack',
                  scopeId: 'user-1',
                  value: { completed: true },
                  version: 1,
                  schemaVersion: 1,
                  updatedAt: '2026-01-01T00:00:00.000Z'
                }
              ],
              nextCursor: null
            };
          }
        }
      });
      const client = new ClassroomIOClient();
      host.attachPort(channel.port1);
      client.attachPort(channel.port2, mockContext);

      await expect(client.settings.get()).resolves.toEqual({ bannerColor: 'blue', maxItems: 5 });

      await expect(
        client.storage.get('note', 'notes', 'resource', { resourceType: 'course', resourceId: 'course-9' })
      ).resolves.toEqual({ ok: true });
      await client.storage.set('note', { text: 'hi' }, 'notes', 'resource', {
        expectedVersion: 1,
        resourceType: 'course',
        resourceId: 'course-9'
      });
      const listResult = await client.storage.list('notes', 'user', {
        allUsers: true,
        resourceType: 'lesson',
        resourceId: 'lesson-1'
      });

      expect(listResult.items[0].scopeId).toBe('user-1');
      expect(seenPayloads).toEqual([
        {
          op: 'get',
          payload: {
            key: 'note',
            namespace: 'notes',
            scope: 'resource',
            resourceType: 'course',
            resourceId: 'course-9'
          }
        },
        {
          op: 'set',
          payload: {
            key: 'note',
            value: { text: 'hi' },
            namespace: 'notes',
            scope: 'resource',
            schemaVersion: 1,
            expectedVersion: 1,
            resourceType: 'course',
            resourceId: 'course-9'
          }
        },
        {
          op: 'list',
          payload: {
            namespace: 'notes',
            scope: 'user',
            allUsers: true,
            resourceType: 'lesson',
            resourceId: 'lesson-1'
          }
        }
      ]);

      client.destroy();
      host.destroy();
    });

    it('returns structured PAYLOAD_TOO_LARGE error from host instead of dropping oversized RPC requests', async () => {
      const channel = new MessageChannel();
      const host = new PluginBridgeHost({
        iframe: {} as HTMLIFrameElement,
        targetOrigin: 'https://plugin.example.com',
        context: mockContext,
        handlers: {}
      });
      host.attachPort(channel.port1);

      const responsePromise = new Promise<MessageEvent['data']>((resolve) => {
        channel.port2.onmessage = (event) => {
          if (event.data?.type === 'CIO_RPC_RESPONSE') resolve(event.data);
        };
      });

      channel.port2.postMessage({
        type: 'CIO_RPC_REQUEST',
        id: 'req-oversized',
        action: 'ui:storage:set',
        payload: {
          key: 'big',
          value: 'x'.repeat(BRIDGE_MAX_REQUEST_BYTES + 100)
        }
      });

      await expect(responsePromise).resolves.toMatchObject({
        type: 'CIO_RPC_RESPONSE',
        id: 'req-oversized',
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE'
        }
      });

      channel.port2.close();
      host.destroy();
    });

    it('supports host modals, drawers, overlay close, and live context updates', async () => {
      const channel = new MessageChannel();
      const events: unknown[] = [];

      const host = new PluginBridgeHost({
        iframe: {} as HTMLIFrameElement,
        targetOrigin: 'https://plugin.example.com',
        context: mockContext,
        handlers: {
          onModalOpen: async (payload) => {
            events.push({ kind: 'modal', payload });
          },
          onDrawerOpen: async (payload) => {
            events.push({ kind: 'drawer', payload });
          },
          onOverlayClose: async () => {
            events.push({ kind: 'close' });
          }
        }
      });
      const client = new ClassroomIOClient();
      host.attachPort(channel.port1);
      client.attachPort(channel.port2, mockContext);

      const contextChanges: PluginContext[] = [];
      const unsubscribe = client.context.onChange((ctx) => {
        contextChanges.push(ctx);
      });

      await client.ui.openModal({
        entrypoint: 'modalView',
        title: 'Inspect',
        size: 'lg',
        params: { tab: 'overview', count: 2 }
      });
      await client.ui.openDrawer({
        entrypoint: 'drawerView',
        title: 'Notes',
        side: 'right',
        params: { filter: 'all' }
      });
      await client.ui.closeOverlay();

      const updatedContext: PluginContext = {
        ...mockContext,
        surface: {
          target: 'course.settings',
          resource: { type: 'course', id: 'course-2', overlayParams: { tab: 'overview' } }
        }
      };
      host.setContext(updatedContext);

      await vi.waitFor(() => expect(contextChanges).toHaveLength(1));
      expect(client.context.current()).toEqual(updatedContext);
      await expect(client.context.get()).resolves.toEqual(updatedContext);
      expect(events).toEqual([
        {
          kind: 'modal',
          payload: {
            entrypoint: 'modalView',
            title: 'Inspect',
            size: 'lg',
            params: { tab: 'overview', count: 2 }
          }
        },
        {
          kind: 'drawer',
          payload: {
            entrypoint: 'drawerView',
            title: 'Notes',
            side: 'right',
            params: { filter: 'all' }
          }
        },
        { kind: 'close' }
      ]);

      unsubscribe();
      client.destroy();
      host.destroy();
    });

    it('rejects unsupported overlay calls and oversized overlay params', async () => {
      const channel = new MessageChannel();
      const host = new PluginBridgeHost({
        iframe: {} as HTMLIFrameElement,
        targetOrigin: 'https://plugin.example.com',
        context: mockContext,
        handlers: {}
      });
      const client = new ClassroomIOClient();
      host.attachPort(channel.port1);
      client.attachPort(channel.port2, mockContext);

      await expect(client.ui.openModal({ entrypoint: 'modalView' })).rejects.toMatchObject({ code: 'NOT_SUPPORTED' });
      await expect(
        client.ui.openDrawer({
          entrypoint: 'drawerView',
          params: Object.fromEntries(Array.from({ length: 21 }, (_, idx) => [`k${idx}`, idx]))
        })
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' });

      client.destroy();
      host.destroy();
    });
  });
});
