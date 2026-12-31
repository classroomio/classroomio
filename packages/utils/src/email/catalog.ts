import type { EmailLocale, StudentEmailLocaleCopy } from './index';

const en: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'All rights reserved.',
    website: 'Website',
    terms: 'Terms',
    privacy: 'Privacy',
    poweredBy: 'Powered by ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'You are invited to join a course',
      body: '<p>Hi there,</p><p>You have been invited to join <strong>{{course_name}}</strong> on {{org_name}}.</p><p>This invitation expires at <strong>{{expires_at}}</strong>.</p>',
      cta: 'Join course'
    },
    studentCourseWelcome: {
      subject: 'You have access to {{course_name}}',
      body: '<p>Hi there,</p><p>You now have access to <strong>{{course_name}}</strong> in <strong>{{org_name}}</strong>.</p><p>If you run into any issues, reach out to your instructor.</p><p>Cheers,<br>{{org_name}}</p>',
      cta: 'Open course'
    },
    studentCourseCompletion: {
      subject: 'Congratulations — you completed the course requirements',
      body: '<p>Hi {{student_name}},</p><p>Congratulations! You have met the completion requirements for <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Cheers,<br>{{org_name}}</p>',
      cta: 'View certificate'
    },
    studentOrgInvite: {
      subject: 'You have been invited to join as a student',
      body: '<p>Hi there,</p><p>You have been invited to join <strong>{{org_name}}</strong> as a student.</p>{{course_names}}<p>This invitation expires at <strong>{{expires_at}}</strong>.</p>',
      cta: 'Accept invitation'
    },
    studentCohortWelcome: {
      subject: 'You have access to a cohort',
      body: '<p>Hi there,</p><p>You now have access to <strong>{{cohort_name}}</strong> in <strong>{{org_name}}</strong>.</p><p>If you run into any issues, reach out to your instructor.</p><p>Cheers,<br>{{org_name}}</p>',
      cta: 'Open cohort'
    },
    studentProvePayment: {
      subject: 'One more step left',
      body: '<p>Hi {{student_name}},</p><p>You are one step closer to joining <strong>{{course_name}}</strong>.</p><p>Please send your proof of payment to <strong>{{teacher_email}}</strong> to join the course.</p><p>Talk to you soon and see you in class.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Hi there,</p><p>The goal <strong>{{goal_title}}</strong> in <strong>{{cohort_name}}</strong> at {{org_name}} needs your attention.</p><p>{{due_status}}</p><p>Your progress: <strong>{{completed_count}} of {{required_count}} courses completed</strong>.</p><p>Cheers,<br>{{org_name}}</p>',
      cta: 'Open the LMS'
    },
    quizAssigned: {
      subject: 'You have a quiz to complete',
      body: '<p>Hi there,</p><p>A quiz — <strong>{{exercise_title}}</strong> — has been assigned to you in <strong>{{course_name}}</strong> at <strong>{{org_name}}</strong>.</p><p>Cheers,<br>{{org_name}}</p>',
      cta: 'Take the quiz'
    },
    sessionReminder: {
      subject: 'Reminder: your live session is coming up',
      body: '<p>Hi there,</p><p>Your live session <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> starts <strong>{{when}}</strong>.</p><p><strong>When:</strong> {{session_time}}</p><p>See you there,<br>{{org_name}}</p>',
      cta: 'Join the session'
    },
    sessionUpdated: {
      subject: 'Updated: your live session details changed',
      body: '<p>Hi there,</p><p>The live session <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> has been updated.</p><p><strong>New time:</strong> {{session_time}}</p><p>The attached calendar invitation will update the event on your calendar.</p><p>Cheers,<br>{{org_name}}</p>',
      cta: 'Join the session'
    },
    submissionGraded: {
      subject: 'Your exercise submission has been updated',
      body: '<p>Hello {{student_name}},</p><p>The status of your submission for <strong>{{exercise_title}}</strong> in <strong>{{course_name}}</strong> is now <strong>{{status}}</strong>.</p><p><strong>Your score:</strong> {{score}}</p><p>This exercise is part of the lesson <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Open exercise',
      ctaWhenScored: 'View your result'
    },
    newsfeedPost: {
      subject: 'New post in course',
      body: '<p><strong>{{teacher_name}}</strong> made a post in a course you are taking: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'View post'
    }
  }
};

const fr: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Tous droits réservés.',
    website: 'Site web',
    terms: 'Conditions',
    privacy: 'Confidentialité',
    poweredBy: 'Propulsé par ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Vous êtes invité à rejoindre un cours',
      body: '<p>Bonjour,</p><p>Vous êtes invité à rejoindre <strong>{{course_name}}</strong> sur {{org_name}}.</p><p>Cette invitation expire le <strong>{{expires_at}}</strong>.</p>',
      cta: 'Rejoindre le cours'
    },
    studentCourseWelcome: {
      subject: 'Vous avez accès à {{course_name}}',
      body: '<p>Bonjour,</p><p>Vous avez maintenant accès à <strong>{{course_name}}</strong> dans <strong>{{org_name}}</strong>.</p><p>En cas de problème, contactez votre formateur.</p><p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Ouvrir le cours'
    },
    studentCourseCompletion: {
      subject: 'Félicitations — vous avez terminé le cours',
      body: '<p>Bonjour {{student_name}},</p><p>Félicitations ! Vous avez rempli les conditions de réussite de <strong>{{course_name}}</strong>.</p>{{course_message}}<p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Voir le certificat'
    },
    studentOrgInvite: {
      subject: 'Vous êtes invité à rejoindre en tant qu’apprenant',
      body: '<p>Bonjour,</p><p>Vous êtes invité à rejoindre <strong>{{org_name}}</strong> en tant qu’apprenant.</p>{{course_names}}<p>Cette invitation expire le <strong>{{expires_at}}</strong>.</p>',
      cta: 'Accepter l’invitation'
    },
    studentCohortWelcome: {
      subject: 'Vous avez accès à une cohorte',
      body: '<p>Bonjour,</p><p>Vous avez maintenant accès à <strong>{{cohort_name}}</strong> dans <strong>{{org_name}}</strong>.</p><p>En cas de problème, contactez votre formateur.</p><p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Ouvrir la cohorte'
    },
    studentProvePayment: {
      subject: 'Encore une étape',
      body: '<p>Bonjour {{student_name}},</p><p>Vous êtes tout près de rejoindre <strong>{{course_name}}</strong>.</p><p>Envoyez votre preuve de paiement à <strong>{{teacher_email}}</strong> pour rejoindre le cours.</p><p>À très bientôt en classe.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Bonjour,</p><p>L’objectif <strong>{{goal_title}}</strong> dans <strong>{{cohort_name}}</strong> chez {{org_name}} requiert votre attention.</p><p>{{due_status}}</p><p>Votre progression : <strong>{{completed_count}} cours terminés sur {{required_count}}</strong>.</p><p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Ouvrir le LMS'
    },
    quizAssigned: {
      subject: 'Vous avez un quiz à terminer',
      body: '<p>Bonjour,</p><p>Le quiz <strong>{{exercise_title}}</strong> vous a été attribué dans <strong>{{course_name}}</strong> chez <strong>{{org_name}}</strong>.</p><p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Faire le quiz'
    },
    sessionReminder: {
      subject: 'Rappel : votre session en direct approche',
      body: '<p>Bonjour,</p><p>Votre session <strong>{{session_title}}</strong> dans <strong>{{course_name}}</strong> commence <strong>{{when}}</strong>.</p><p><strong>Quand :</strong> {{session_time}}</p><p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Rejoindre la session'
    },
    sessionUpdated: {
      subject: 'Mise à jour : les détails de votre session ont changé',
      body: '<p>Bonjour,</p><p>La session <strong>{{session_title}}</strong> dans <strong>{{course_name}}</strong> a été mise à jour.</p><p><strong>Nouvel horaire :</strong> {{session_time}}</p><p>L’invitation de calendrier jointe mettra votre événement à jour.</p><p>À bientôt,<br>{{org_name}}</p>',
      cta: 'Rejoindre la session'
    },
    submissionGraded: {
      subject: 'Votre devoir a été mis à jour',
      body: '<p>Bonjour {{student_name}},</p><p>Le statut de votre devoir <strong>{{exercise_title}}</strong> du cours <strong>{{course_name}}</strong> est maintenant <strong>{{status}}</strong>.</p><p><strong>Votre score :</strong> {{score}}</p><p>Cet exercice fait partie de la leçon <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Ouvrir l’exercice',
      ctaWhenScored: 'Voir votre résultat'
    },
    newsfeedPost: {
      subject: 'Nouvelle publication dans le cours',
      body: '<p><strong>{{teacher_name}}</strong> a publié dans un cours que vous suivez : <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Voir la publication'
    }
  }
};

const de: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Alle Rechte vorbehalten.',
    website: 'Website',
    terms: 'Bedingungen',
    privacy: 'Datenschutz',
    poweredBy: 'Bereitgestellt von ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Sie wurden zu einem Kurs eingeladen',
      body: '<p>Hallo,</p><p>Sie wurden eingeladen, <strong>{{course_name}}</strong> bei {{org_name}} beizutreten.</p><p>Diese Einladung läuft am <strong>{{expires_at}}</strong> ab.</p>',
      cta: 'Kurs beitreten'
    },
    studentCourseWelcome: {
      subject: 'Sie haben Zugriff auf {{course_name}}',
      body: '<p>Hallo,</p><p>Sie haben jetzt Zugriff auf <strong>{{course_name}}</strong> bei <strong>{{org_name}}</strong>.</p><p>Bei Problemen wenden Sie sich an Ihre Lehrkraft.</p><p>Viele Grüße,<br>{{org_name}}</p>',
      cta: 'Kurs öffnen'
    },
    studentCourseCompletion: {
      subject: 'Glückwunsch — Sie haben den Kurs abgeschlossen',
      body: '<p>Hallo {{student_name}},</p><p>Glückwunsch! Sie haben die Anforderungen für <strong>{{course_name}}</strong> erfüllt.</p>{{course_message}}<p>Viele Grüße,<br>{{org_name}}</p>',
      cta: 'Zertifikat ansehen'
    },
    studentOrgInvite: {
      subject: 'Sie wurden als Lernende:r eingeladen',
      body: '<p>Hallo,</p><p>Sie wurden eingeladen, <strong>{{org_name}}</strong> als Lernende:r beizutreten.</p>{{course_names}}<p>Diese Einladung läuft am <strong>{{expires_at}}</strong> ab.</p>',
      cta: 'Einladung annehmen'
    },
    studentCohortWelcome: {
      subject: 'Sie haben Zugriff auf eine Kohorte',
      body: '<p>Hallo,</p><p>Sie haben jetzt Zugriff auf <strong>{{cohort_name}}</strong> bei <strong>{{org_name}}</strong>.</p><p>Bei Problemen wenden Sie sich an Ihre Lehrkraft.</p><p>Viele Grüße,<br>{{org_name}}</p>',
      cta: 'Kohorte öffnen'
    },
    studentProvePayment: {
      subject: 'Nur noch ein Schritt',
      body: '<p>Hallo {{student_name}},</p><p>Sie sind dem Beitritt zu <strong>{{course_name}}</strong> einen Schritt näher.</p><p>Senden Sie Ihren Zahlungsnachweis an <strong>{{teacher_email}}</strong>, um dem Kurs beizutreten.</p><p>Bis bald im Kurs.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Hallo,</p><p>Das Ziel <strong>{{goal_title}}</strong> in <strong>{{cohort_name}}</strong> bei {{org_name}} benötigt Ihre Aufmerksamkeit.</p><p>{{due_status}}</p><p>Fortschritt: <strong>{{completed_count}} von {{required_count}} Kursen abgeschlossen</strong>.</p><p>Viele Grüße,<br>{{org_name}}</p>',
      cta: 'LMS öffnen'
    },
    quizAssigned: {
      subject: 'Sie haben ein Quiz zu erledigen',
      body: '<p>Hallo,</p><p>Das Quiz <strong>{{exercise_title}}</strong> wurde Ihnen in <strong>{{course_name}}</strong> bei <strong>{{org_name}}</strong> zugewiesen.</p><p>Viele Grüße,<br>{{org_name}}</p>',
      cta: 'Quiz starten'
    },
    sessionReminder: {
      subject: 'Erinnerung: Ihre Live-Sitzung beginnt bald',
      body: '<p>Hallo,</p><p>Ihre Live-Sitzung <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> beginnt <strong>{{when}}</strong>.</p><p><strong>Zeit:</strong> {{session_time}}</p><p>Bis gleich,<br>{{org_name}}</p>',
      cta: 'Sitzung beitreten'
    },
    sessionUpdated: {
      subject: 'Aktualisiert: Ihre Sitzungsdetails wurden geändert',
      body: '<p>Hallo,</p><p>Die Live-Sitzung <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> wurde aktualisiert.</p><p><strong>Neue Zeit:</strong> {{session_time}}</p><p>Die angehängte Kalendereinladung aktualisiert Ihren Termin.</p><p>Viele Grüße,<br>{{org_name}}</p>',
      cta: 'Sitzung beitreten'
    },
    submissionGraded: {
      subject: 'Ihre Einreichung wurde aktualisiert',
      body: '<p>Hallo {{student_name}},</p><p>Der Status Ihrer Einreichung für <strong>{{exercise_title}}</strong> im Kurs <strong>{{course_name}}</strong> ist jetzt <strong>{{status}}</strong>.</p><p><strong>Ihre Punktzahl:</strong> {{score}}</p><p>Diese Übung gehört zur Lektion <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Übung öffnen',
      ctaWhenScored: 'Ergebnis ansehen'
    },
    newsfeedPost: {
      subject: 'Neuer Beitrag im Kurs',
      body: '<p><strong>{{teacher_name}}</strong> hat in Ihrem Kurs <strong>{{course_name}}</strong> einen Beitrag veröffentlicht.</p>{{post_content}}',
      cta: 'Beitrag ansehen'
    }
  }
};

const es: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Todos los derechos reservados.',
    website: 'Sitio web',
    terms: 'Términos',
    privacy: 'Privacidad',
    poweredBy: 'Con la tecnología de ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Te han invitado a unirte a un curso',
      body: '<p>Hola,</p><p>Te han invitado a unirte a <strong>{{course_name}}</strong> en {{org_name}}.</p><p>Esta invitación vence el <strong>{{expires_at}}</strong>.</p>',
      cta: 'Unirse al curso'
    },
    studentCourseWelcome: {
      subject: 'Tienes acceso a {{course_name}}',
      body: '<p>Hola,</p><p>Ya tienes acceso a <strong>{{course_name}}</strong> en <strong>{{org_name}}</strong>.</p><p>Si tienes algún problema, contacta con tu instructor.</p><p>Saludos,<br>{{org_name}}</p>',
      cta: 'Abrir curso'
    },
    studentCourseCompletion: {
      subject: 'Enhorabuena: has completado el curso',
      body: '<p>Hola {{student_name}},</p><p>¡Enhorabuena! Has cumplido los requisitos de <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Saludos,<br>{{org_name}}</p>',
      cta: 'Ver certificado'
    },
    studentOrgInvite: {
      subject: 'Te han invitado a unirte como estudiante',
      body: '<p>Hola,</p><p>Te han invitado a unirte a <strong>{{org_name}}</strong> como estudiante.</p>{{course_names}}<p>Esta invitación vence el <strong>{{expires_at}}</strong>.</p>',
      cta: 'Aceptar invitación'
    },
    studentCohortWelcome: {
      subject: 'Tienes acceso a una cohorte',
      body: '<p>Hola,</p><p>Ya tienes acceso a <strong>{{cohort_name}}</strong> en <strong>{{org_name}}</strong>.</p><p>Si tienes algún problema, contacta con tu instructor.</p><p>Saludos,<br>{{org_name}}</p>',
      cta: 'Abrir cohorte'
    },
    studentProvePayment: {
      subject: 'Solo falta un paso',
      body: '<p>Hola {{student_name}},</p><p>Estás más cerca de unirte a <strong>{{course_name}}</strong>.</p><p>Envía el comprobante de pago a <strong>{{teacher_email}}</strong> para unirte al curso.</p><p>Nos vemos pronto en clase.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Hola,</p><p>El objetivo <strong>{{goal_title}}</strong> de <strong>{{cohort_name}}</strong> en {{org_name}} necesita tu atención.</p><p>{{due_status}}</p><p>Tu progreso: <strong>{{completed_count}} de {{required_count}} cursos completados</strong>.</p><p>Saludos,<br>{{org_name}}</p>',
      cta: 'Abrir el LMS'
    },
    quizAssigned: {
      subject: 'Tienes un cuestionario pendiente',
      body: '<p>Hola,</p><p>Se te ha asignado el cuestionario <strong>{{exercise_title}}</strong> en <strong>{{course_name}}</strong> de <strong>{{org_name}}</strong>.</p><p>Saludos,<br>{{org_name}}</p>',
      cta: 'Hacer el cuestionario'
    },
    sessionReminder: {
      subject: 'Recordatorio: tu sesión en directo se acerca',
      body: '<p>Hola,</p><p>Tu sesión <strong>{{session_title}}</strong> de <strong>{{course_name}}</strong> comienza <strong>{{when}}</strong>.</p><p><strong>Cuándo:</strong> {{session_time}}</p><p>Nos vemos,<br>{{org_name}}</p>',
      cta: 'Unirse a la sesión'
    },
    sessionUpdated: {
      subject: 'Actualización: cambiaron los datos de tu sesión',
      body: '<p>Hola,</p><p>La sesión <strong>{{session_title}}</strong> de <strong>{{course_name}}</strong> se ha actualizado.</p><p><strong>Nueva hora:</strong> {{session_time}}</p><p>La invitación de calendario adjunta actualizará el evento.</p><p>Saludos,<br>{{org_name}}</p>',
      cta: 'Unirse a la sesión'
    },
    submissionGraded: {
      subject: 'Tu entrega se ha actualizado',
      body: '<p>Hola {{student_name}},</p><p>El estado de tu entrega de <strong>{{exercise_title}}</strong> del curso <strong>{{course_name}}</strong> ahora es <strong>{{status}}</strong>.</p><p><strong>Tu puntuación:</strong> {{score}}</p><p>Este ejercicio corresponde a la lección <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Abrir ejercicio',
      ctaWhenScored: 'Ver tu resultado'
    },
    newsfeedPost: {
      subject: 'Nueva publicación en el curso',
      body: '<p><strong>{{teacher_name}}</strong> publicó en uno de tus cursos: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Ver publicación'
    }
  }
};

const pt: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Todos os direitos reservados.',
    website: 'Site',
    terms: 'Termos',
    privacy: 'Privacidade',
    poweredBy: 'Com tecnologia ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Você foi convidado para participar de um curso',
      body: '<p>Olá,</p><p>Você foi convidado para participar de <strong>{{course_name}}</strong> na {{org_name}}.</p><p>Este convite expira em <strong>{{expires_at}}</strong>.</p>',
      cta: 'Participar do curso'
    },
    studentCourseWelcome: {
      subject: 'Você tem acesso a {{course_name}}',
      body: '<p>Olá,</p><p>Agora você tem acesso a <strong>{{course_name}}</strong> na <strong>{{org_name}}</strong>.</p><p>Se tiver algum problema, fale com seu instrutor.</p><p>Até breve,<br>{{org_name}}</p>',
      cta: 'Abrir curso'
    },
    studentCourseCompletion: {
      subject: 'Parabéns — você concluiu o curso',
      body: '<p>Olá, {{student_name}},</p><p>Parabéns! Você cumpriu os requisitos de <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Até breve,<br>{{org_name}}</p>',
      cta: 'Ver certificado'
    },
    studentOrgInvite: {
      subject: 'Você foi convidado para participar como aluno',
      body: '<p>Olá,</p><p>Você foi convidado para participar da <strong>{{org_name}}</strong> como aluno.</p>{{course_names}}<p>Este convite expira em <strong>{{expires_at}}</strong>.</p>',
      cta: 'Aceitar convite'
    },
    studentCohortWelcome: {
      subject: 'Você tem acesso a uma turma',
      body: '<p>Olá,</p><p>Agora você tem acesso a <strong>{{cohort_name}}</strong> na <strong>{{org_name}}</strong>.</p><p>Se tiver algum problema, fale com seu instrutor.</p><p>Até breve,<br>{{org_name}}</p>',
      cta: 'Abrir turma'
    },
    studentProvePayment: {
      subject: 'Falta só mais um passo',
      body: '<p>Olá, {{student_name}},</p><p>Você está mais perto de participar de <strong>{{course_name}}</strong>.</p><p>Envie o comprovante de pagamento para <strong>{{teacher_email}}</strong> para entrar no curso.</p><p>Nos vemos em breve na aula.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Olá,</p><p>A meta <strong>{{goal_title}}</strong> em <strong>{{cohort_name}}</strong> na {{org_name}} precisa da sua atenção.</p><p>{{due_status}}</p><p>Seu progresso: <strong>{{completed_count}} de {{required_count}} cursos concluídos</strong>.</p><p>Até breve,<br>{{org_name}}</p>',
      cta: 'Abrir o LMS'
    },
    quizAssigned: {
      subject: 'Você tem um questionário para concluir',
      body: '<p>Olá,</p><p>O questionário <strong>{{exercise_title}}</strong> foi atribuído a você em <strong>{{course_name}}</strong> na <strong>{{org_name}}</strong>.</p><p>Até breve,<br>{{org_name}}</p>',
      cta: 'Fazer questionário'
    },
    sessionReminder: {
      subject: 'Lembrete: sua sessão ao vivo está próxima',
      body: '<p>Olá,</p><p>Sua sessão <strong>{{session_title}}</strong> em <strong>{{course_name}}</strong> começa <strong>{{when}}</strong>.</p><p><strong>Quando:</strong> {{session_time}}</p><p>Até lá,<br>{{org_name}}</p>',
      cta: 'Entrar na sessão'
    },
    sessionUpdated: {
      subject: 'Atualização: os dados da sua sessão mudaram',
      body: '<p>Olá,</p><p>A sessão <strong>{{session_title}}</strong> em <strong>{{course_name}}</strong> foi atualizada.</p><p><strong>Novo horário:</strong> {{session_time}}</p><p>O convite de calendário anexado atualizará o evento.</p><p>Até breve,<br>{{org_name}}</p>',
      cta: 'Entrar na sessão'
    },
    submissionGraded: {
      subject: 'Sua atividade foi atualizada',
      body: '<p>Olá, {{student_name}},</p><p>O status da sua atividade <strong>{{exercise_title}}</strong> do curso <strong>{{course_name}}</strong> agora é <strong>{{status}}</strong>.</p><p><strong>Sua pontuação:</strong> {{score}}</p><p>Este exercício pertence à lição <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Abrir exercício',
      ctaWhenScored: 'Ver seu resultado'
    },
    newsfeedPost: {
      subject: 'Nova publicação no curso',
      body: '<p><strong>{{teacher_name}}</strong> publicou em um curso que você faz: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Ver publicação'
    }
  }
};

const hi: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'सर्वाधिकार सुरक्षित।',
    website: 'वेबसाइट',
    terms: 'शर्तें',
    privacy: 'गोपनीयता',
    poweredBy: 'ClassroomIO द्वारा संचालित'
  },
  templates: {
    studentCourseInvite: {
      subject: 'आपको एक कोर्स में शामिल होने के लिए आमंत्रित किया गया है',
      body: '<p>नमस्ते,</p><p>आपको {{org_name}} पर <strong>{{course_name}}</strong> में शामिल होने के लिए आमंत्रित किया गया है।</p><p>यह आमंत्रण <strong>{{expires_at}}</strong> को समाप्त होगा।</p>',
      cta: 'कोर्स में शामिल हों'
    },
    studentCourseWelcome: {
      subject: 'आपको {{course_name}} की पहुँच मिल गई है',
      body: '<p>नमस्ते,</p><p>अब आपको <strong>{{org_name}}</strong> में <strong>{{course_name}}</strong> की पहुँच है।</p><p>किसी समस्या पर अपने प्रशिक्षक से संपर्क करें।</p><p>शुभकामनाएँ,<br>{{org_name}}</p>',
      cta: 'कोर्स खोलें'
    },
    studentCourseCompletion: {
      subject: 'बधाई — आपने कोर्स पूरा कर लिया',
      body: '<p>नमस्ते {{student_name}},</p><p>बधाई! आपने <strong>{{course_name}}</strong> की पूर्णता आवश्यकताएँ पूरी कर ली हैं।</p>{{course_message}}<p>शुभकामनाएँ,<br>{{org_name}}</p>',
      cta: 'प्रमाणपत्र देखें'
    },
    studentOrgInvite: {
      subject: 'आपको विद्यार्थी के रूप में शामिल होने का आमंत्रण मिला है',
      body: '<p>नमस्ते,</p><p>आपको विद्यार्थी के रूप में <strong>{{org_name}}</strong> में शामिल होने के लिए आमंत्रित किया गया है।</p>{{course_names}}<p>यह आमंत्रण <strong>{{expires_at}}</strong> को समाप्त होगा।</p>',
      cta: 'आमंत्रण स्वीकार करें'
    },
    studentCohortWelcome: {
      subject: 'आपको एक समूह की पहुँच मिल गई है',
      body: '<p>नमस्ते,</p><p>अब आपको <strong>{{org_name}}</strong> में <strong>{{cohort_name}}</strong> की पहुँच है।</p><p>किसी समस्या पर अपने प्रशिक्षक से संपर्क करें।</p><p>शुभकामनाएँ,<br>{{org_name}}</p>',
      cta: 'समूह खोलें'
    },
    studentProvePayment: {
      subject: 'बस एक कदम और',
      body: '<p>नमस्ते {{student_name}},</p><p>आप <strong>{{course_name}}</strong> में शामिल होने के एक कदम और करीब हैं।</p><p>कोर्स में शामिल होने के लिए भुगतान प्रमाण <strong>{{teacher_email}}</strong> पर भेजें।</p><p>कक्षा में जल्द मिलेंगे।</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>नमस्ते,</p><p>{{org_name}} के <strong>{{cohort_name}}</strong> में लक्ष्य <strong>{{goal_title}}</strong> पर ध्यान देने की आवश्यकता है।</p><p>{{due_status}}</p><p>आपकी प्रगति: <strong>{{required_count}} में से {{completed_count}} कोर्स पूरे</strong>।</p><p>शुभकामनाएँ,<br>{{org_name}}</p>',
      cta: 'LMS खोलें'
    },
    quizAssigned: {
      subject: 'आपको एक क्विज़ पूरा करना है',
      body: '<p>नमस्ते,</p><p><strong>{{org_name}}</strong> के <strong>{{course_name}}</strong> में क्विज़ <strong>{{exercise_title}}</strong> आपको दिया गया है।</p><p>शुभकामनाएँ,<br>{{org_name}}</p>',
      cta: 'क्विज़ शुरू करें'
    },
    sessionReminder: {
      subject: 'रिमाइंडर: आपका लाइव सत्र जल्द शुरू होगा',
      body: '<p>नमस्ते,</p><p><strong>{{course_name}}</strong> में आपका लाइव सत्र <strong>{{session_title}}</strong> <strong>{{when}}</strong> शुरू होगा।</p><p><strong>समय:</strong> {{session_time}}</p><p>वहाँ मिलते हैं,<br>{{org_name}}</p>',
      cta: 'सत्र में शामिल हों'
    },
    sessionUpdated: {
      subject: 'अपडेट: आपके लाइव सत्र का विवरण बदल गया है',
      body: '<p>नमस्ते,</p><p><strong>{{course_name}}</strong> में लाइव सत्र <strong>{{session_title}}</strong> अपडेट किया गया है।</p><p><strong>नया समय:</strong> {{session_time}}</p><p>संलग्न कैलेंडर आमंत्रण आपके ईवेंट को अपडेट कर देगा।</p><p>शुभकामनाएँ,<br>{{org_name}}</p>',
      cta: 'सत्र में शामिल हों'
    },
    submissionGraded: {
      subject: 'आपकी गतिविधि अपडेट हो गई है',
      body: '<p>नमस्ते {{student_name}},</p><p><strong>{{course_name}}</strong> में <strong>{{exercise_title}}</strong> के लिए आपकी गतिविधि की स्थिति अब <strong>{{status}}</strong> है।</p><p><strong>आपका स्कोर:</strong> {{score}}</p><p>यह अभ्यास <strong>{{lesson_title}}</strong> पाठ का हिस्सा है।</p>',
      cta: 'अभ्यास खोलें',
      ctaWhenScored: 'अपना परिणाम देखें'
    },
    newsfeedPost: {
      subject: 'कोर्स में नई पोस्ट',
      body: '<p><strong>{{teacher_name}}</strong> ने आपके कोर्स <strong>{{course_name}}</strong> में पोस्ट की है।</p>{{post_content}}',
      cta: 'पोस्ट देखें'
    }
  }
};

const vi: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Đã đăng ký bản quyền.',
    website: 'Trang web',
    terms: 'Điều khoản',
    privacy: 'Quyền riêng tư',
    poweredBy: 'Được hỗ trợ bởi ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Bạn được mời tham gia một khóa học',
      body: '<p>Xin chào,</p><p>Bạn được mời tham gia <strong>{{course_name}}</strong> tại {{org_name}}.</p><p>Lời mời này hết hạn vào <strong>{{expires_at}}</strong>.</p>',
      cta: 'Tham gia khóa học'
    },
    studentCourseWelcome: {
      subject: 'Bạn đã có quyền truy cập {{course_name}}',
      body: '<p>Xin chào,</p><p>Bạn đã có quyền truy cập <strong>{{course_name}}</strong> tại <strong>{{org_name}}</strong>.</p><p>Nếu gặp vấn đề, hãy liên hệ với giảng viên.</p><p>Thân mến,<br>{{org_name}}</p>',
      cta: 'Mở khóa học'
    },
    studentCourseCompletion: {
      subject: 'Chúc mừng — bạn đã hoàn thành khóa học',
      body: '<p>Xin chào {{student_name}},</p><p>Chúc mừng! Bạn đã đáp ứng yêu cầu hoàn thành <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Thân mến,<br>{{org_name}}</p>',
      cta: 'Xem chứng chỉ'
    },
    studentOrgInvite: {
      subject: 'Bạn được mời tham gia với tư cách học viên',
      body: '<p>Xin chào,</p><p>Bạn được mời tham gia <strong>{{org_name}}</strong> với tư cách học viên.</p>{{course_names}}<p>Lời mời này hết hạn vào <strong>{{expires_at}}</strong>.</p>',
      cta: 'Chấp nhận lời mời'
    },
    studentCohortWelcome: {
      subject: 'Bạn đã có quyền truy cập một nhóm học',
      body: '<p>Xin chào,</p><p>Bạn đã có quyền truy cập <strong>{{cohort_name}}</strong> tại <strong>{{org_name}}</strong>.</p><p>Nếu gặp vấn đề, hãy liên hệ với giảng viên.</p><p>Thân mến,<br>{{org_name}}</p>',
      cta: 'Mở nhóm học'
    },
    studentProvePayment: {
      subject: 'Chỉ còn một bước nữa',
      body: '<p>Xin chào {{student_name}},</p><p>Bạn đã tiến gần hơn đến việc tham gia <strong>{{course_name}}</strong>.</p><p>Hãy gửi bằng chứng thanh toán đến <strong>{{teacher_email}}</strong> để tham gia khóa học.</p><p>Hẹn gặp bạn trong lớp.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Xin chào,</p><p>Mục tiêu <strong>{{goal_title}}</strong> trong <strong>{{cohort_name}}</strong> tại {{org_name}} cần bạn chú ý.</p><p>{{due_status}}</p><p>Tiến độ: <strong>đã hoàn thành {{completed_count}}/{{required_count}} khóa học</strong>.</p><p>Thân mến,<br>{{org_name}}</p>',
      cta: 'Mở LMS'
    },
    quizAssigned: {
      subject: 'Bạn có một bài kiểm tra cần hoàn thành',
      body: '<p>Xin chào,</p><p>Bài kiểm tra <strong>{{exercise_title}}</strong> đã được giao cho bạn trong <strong>{{course_name}}</strong> tại <strong>{{org_name}}</strong>.</p><p>Thân mến,<br>{{org_name}}</p>',
      cta: 'Làm bài kiểm tra'
    },
    sessionReminder: {
      subject: 'Nhắc nhở: buổi học trực tiếp sắp bắt đầu',
      body: '<p>Xin chào,</p><p>Buổi học <strong>{{session_title}}</strong> trong <strong>{{course_name}}</strong> bắt đầu <strong>{{when}}</strong>.</p><p><strong>Thời gian:</strong> {{session_time}}</p><p>Hẹn gặp bạn,<br>{{org_name}}</p>',
      cta: 'Tham gia buổi học'
    },
    sessionUpdated: {
      subject: 'Cập nhật: thông tin buổi học đã thay đổi',
      body: '<p>Xin chào,</p><p>Buổi học <strong>{{session_title}}</strong> trong <strong>{{course_name}}</strong> đã được cập nhật.</p><p><strong>Thời gian mới:</strong> {{session_time}}</p><p>Lời mời lịch đính kèm sẽ cập nhật sự kiện của bạn.</p><p>Thân mến,<br>{{org_name}}</p>',
      cta: 'Tham gia buổi học'
    },
    submissionGraded: {
      subject: 'Bài nộp của bạn đã được cập nhật',
      body: '<p>Xin chào {{student_name}},</p><p>Trạng thái bài nộp <strong>{{exercise_title}}</strong> trong khóa học <strong>{{course_name}}</strong> hiện là <strong>{{status}}</strong>.</p><p><strong>Điểm của bạn:</strong> {{score}}</p><p>Bài tập này thuộc bài học <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Mở bài tập',
      ctaWhenScored: 'Xem kết quả của bạn'
    },
    newsfeedPost: {
      subject: 'Bài đăng mới trong khóa học',
      body: '<p><strong>{{teacher_name}}</strong> đã đăng bài trong khóa học <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Xem bài đăng'
    }
  }
};

const ru: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Все права защищены.',
    website: 'Сайт',
    terms: 'Условия',
    privacy: 'Конфиденциальность',
    poweredBy: 'Работает на ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Вас пригласили на курс',
      body: '<p>Здравствуйте!</p><p>Вас пригласили на курс <strong>{{course_name}}</strong> в {{org_name}}.</p><p>Приглашение действительно до <strong>{{expires_at}}</strong>.</p>',
      cta: 'Присоединиться к курсу'
    },
    studentCourseWelcome: {
      subject: 'Вам доступен курс {{course_name}}',
      body: '<p>Здравствуйте!</p><p>Теперь вам доступен курс <strong>{{course_name}}</strong> в <strong>{{org_name}}</strong>.</p><p>Если возникнут проблемы, обратитесь к преподавателю.</p><p>С уважением,<br>{{org_name}}</p>',
      cta: 'Открыть курс'
    },
    studentCourseCompletion: {
      subject: 'Поздравляем — вы завершили курс',
      body: '<p>Здравствуйте, {{student_name}}!</p><p>Поздравляем! Вы выполнили требования курса <strong>{{course_name}}</strong>.</p>{{course_message}}<p>С уважением,<br>{{org_name}}</p>',
      cta: 'Посмотреть сертификат'
    },
    studentOrgInvite: {
      subject: 'Вас пригласили присоединиться как учащегося',
      body: '<p>Здравствуйте!</p><p>Вас пригласили присоединиться к <strong>{{org_name}}</strong> как учащегося.</p>{{course_names}}<p>Приглашение действительно до <strong>{{expires_at}}</strong>.</p>',
      cta: 'Принять приглашение'
    },
    studentCohortWelcome: {
      subject: 'Вам доступна учебная группа',
      body: '<p>Здравствуйте!</p><p>Теперь вам доступна группа <strong>{{cohort_name}}</strong> в <strong>{{org_name}}</strong>.</p><p>Если возникнут проблемы, обратитесь к преподавателю.</p><p>С уважением,<br>{{org_name}}</p>',
      cta: 'Открыть группу'
    },
    studentProvePayment: {
      subject: 'Остался ещё один шаг',
      body: '<p>Здравствуйте, {{student_name}}!</p><p>Вы стали ближе к участию в <strong>{{course_name}}</strong>.</p><p>Отправьте подтверждение оплаты на <strong>{{teacher_email}}</strong>, чтобы присоединиться к курсу.</p><p>До встречи на занятии.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Здравствуйте!</p><p>Цель <strong>{{goal_title}}</strong> в <strong>{{cohort_name}}</strong> от {{org_name}} требует вашего внимания.</p><p>{{due_status}}</p><p>Прогресс: <strong>завершено {{completed_count}} из {{required_count}} курсов</strong>.</p><p>С уважением,<br>{{org_name}}</p>',
      cta: 'Открыть LMS'
    },
    quizAssigned: {
      subject: 'Вам назначен тест',
      body: '<p>Здравствуйте!</p><p>Вам назначен тест <strong>{{exercise_title}}</strong> в курсе <strong>{{course_name}}</strong> от <strong>{{org_name}}</strong>.</p><p>С уважением,<br>{{org_name}}</p>',
      cta: 'Пройти тест'
    },
    sessionReminder: {
      subject: 'Напоминание: скоро начнётся онлайн-занятие',
      body: '<p>Здравствуйте!</p><p>Занятие <strong>{{session_title}}</strong> в <strong>{{course_name}}</strong> начнётся <strong>{{when}}</strong>.</p><p><strong>Время:</strong> {{session_time}}</p><p>До встречи,<br>{{org_name}}</p>',
      cta: 'Присоединиться'
    },
    sessionUpdated: {
      subject: 'Обновление: данные онлайн-занятия изменились',
      body: '<p>Здравствуйте!</p><p>Занятие <strong>{{session_title}}</strong> в <strong>{{course_name}}</strong> обновлено.</p><p><strong>Новое время:</strong> {{session_time}}</p><p>Приложенное приглашение обновит событие в календаре.</p><p>С уважением,<br>{{org_name}}</p>',
      cta: 'Присоединиться'
    },
    submissionGraded: {
      subject: 'Ваша работа обновлена',
      body: '<p>Здравствуйте, {{student_name}}!</p><p>Статус работы <strong>{{exercise_title}}</strong> в курсе <strong>{{course_name}}</strong>: <strong>{{status}}</strong>.</p><p><strong>Ваш результат:</strong> {{score}}</p><p>Это задание относится к уроку <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Открыть задание',
      ctaWhenScored: 'Посмотреть результат'
    },
    newsfeedPost: {
      subject: 'Новая публикация в курсе',
      body: '<p><strong>{{teacher_name}}</strong> опубликовал(а) запись в курсе <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Посмотреть публикацию'
    }
  }
};

const pl: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Wszelkie prawa zastrzeżone.',
    website: 'Strona',
    terms: 'Warunki',
    privacy: 'Prywatność',
    poweredBy: 'Obsługiwane przez ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Zaproszono Cię do kursu',
      body: '<p>Cześć,</p><p>Zaproszono Cię do kursu <strong>{{course_name}}</strong> w {{org_name}}.</p><p>Zaproszenie wygasa <strong>{{expires_at}}</strong>.</p>',
      cta: 'Dołącz do kursu'
    },
    studentCourseWelcome: {
      subject: 'Masz dostęp do {{course_name}}',
      body: '<p>Cześć,</p><p>Masz teraz dostęp do <strong>{{course_name}}</strong> w <strong>{{org_name}}</strong>.</p><p>W razie problemów skontaktuj się z prowadzącym.</p><p>Pozdrawiamy,<br>{{org_name}}</p>',
      cta: 'Otwórz kurs'
    },
    studentCourseCompletion: {
      subject: 'Gratulacje — kurs został ukończony',
      body: '<p>Cześć {{student_name}},</p><p>Gratulacje! Spełniasz wymagania ukończenia kursu <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Pozdrawiamy,<br>{{org_name}}</p>',
      cta: 'Zobacz certyfikat'
    },
    studentOrgInvite: {
      subject: 'Zaproszono Cię jako osobę uczącą się',
      body: '<p>Cześć,</p><p>Zaproszono Cię do <strong>{{org_name}}</strong> jako osobę uczącą się.</p>{{course_names}}<p>Zaproszenie wygasa <strong>{{expires_at}}</strong>.</p>',
      cta: 'Przyjmij zaproszenie'
    },
    studentCohortWelcome: {
      subject: 'Masz dostęp do grupy',
      body: '<p>Cześć,</p><p>Masz teraz dostęp do <strong>{{cohort_name}}</strong> w <strong>{{org_name}}</strong>.</p><p>W razie problemów skontaktuj się z prowadzącym.</p><p>Pozdrawiamy,<br>{{org_name}}</p>',
      cta: 'Otwórz grupę'
    },
    studentProvePayment: {
      subject: 'Jeszcze tylko jeden krok',
      body: '<p>Cześć {{student_name}},</p><p>Jesteś o krok bliżej dołączenia do <strong>{{course_name}}</strong>.</p><p>Wyślij potwierdzenie płatności na <strong>{{teacher_email}}</strong>, aby dołączyć do kursu.</p><p>Do zobaczenia na zajęciach.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Cześć,</p><p>Cel <strong>{{goal_title}}</strong> w <strong>{{cohort_name}}</strong> w {{org_name}} wymaga Twojej uwagi.</p><p>{{due_status}}</p><p>Postęp: <strong>ukończono {{completed_count}} z {{required_count}} kursów</strong>.</p><p>Pozdrawiamy,<br>{{org_name}}</p>',
      cta: 'Otwórz LMS'
    },
    quizAssigned: {
      subject: 'Masz quiz do ukończenia',
      body: '<p>Cześć,</p><p>Przypisano Ci quiz <strong>{{exercise_title}}</strong> w kursie <strong>{{course_name}}</strong> w <strong>{{org_name}}</strong>.</p><p>Pozdrawiamy,<br>{{org_name}}</p>',
      cta: 'Rozwiąż quiz'
    },
    sessionReminder: {
      subject: 'Przypomnienie: sesja na żywo wkrótce się zacznie',
      body: '<p>Cześć,</p><p>Sesja <strong>{{session_title}}</strong> w <strong>{{course_name}}</strong> zaczyna się <strong>{{when}}</strong>.</p><p><strong>Kiedy:</strong> {{session_time}}</p><p>Do zobaczenia,<br>{{org_name}}</p>',
      cta: 'Dołącz do sesji'
    },
    sessionUpdated: {
      subject: 'Aktualizacja: zmieniono szczegóły sesji',
      body: '<p>Cześć,</p><p>Sesja <strong>{{session_title}}</strong> w <strong>{{course_name}}</strong> została zaktualizowana.</p><p><strong>Nowy termin:</strong> {{session_time}}</p><p>Załączone zaproszenie zaktualizuje wydarzenie w kalendarzu.</p><p>Pozdrawiamy,<br>{{org_name}}</p>',
      cta: 'Dołącz do sesji'
    },
    submissionGraded: {
      subject: 'Twoje zadanie zostało zaktualizowane',
      body: '<p>Cześć {{student_name}},</p><p>Status zadania <strong>{{exercise_title}}</strong> w kursie <strong>{{course_name}}</strong> to teraz <strong>{{status}}</strong>.</p><p><strong>Twój wynik:</strong> {{score}}</p><p>To ćwiczenie należy do lekcji <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Otwórz ćwiczenie',
      ctaWhenScored: 'Zobacz swój wynik'
    },
    newsfeedPost: {
      subject: 'Nowy wpis w kursie',
      body: '<p><strong>{{teacher_name}}</strong> opublikował(a) wpis w kursie <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Zobacz wpis'
    }
  }
};

const da: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Alle rettigheder forbeholdes.',
    website: 'Websted',
    terms: 'Vilkår',
    privacy: 'Privatliv',
    poweredBy: 'Drevet af ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Du er inviteret til et kursus',
      body: '<p>Hej,</p><p>Du er inviteret til <strong>{{course_name}}</strong> hos {{org_name}}.</p><p>Invitationen udløber <strong>{{expires_at}}</strong>.</p>',
      cta: 'Deltag i kurset'
    },
    studentCourseWelcome: {
      subject: 'Du har adgang til {{course_name}}',
      body: '<p>Hej,</p><p>Du har nu adgang til <strong>{{course_name}}</strong> hos <strong>{{org_name}}</strong>.</p><p>Kontakt din underviser, hvis du oplever problemer.</p><p>Venlig hilsen,<br>{{org_name}}</p>',
      cta: 'Åbn kursus'
    },
    studentCourseCompletion: {
      subject: 'Tillykke — du har gennemført kurset',
      body: '<p>Hej {{student_name}},</p><p>Tillykke! Du har opfyldt kravene til <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Venlig hilsen,<br>{{org_name}}</p>',
      cta: 'Se certifikat'
    },
    studentOrgInvite: {
      subject: 'Du er inviteret som kursist',
      body: '<p>Hej,</p><p>Du er inviteret til <strong>{{org_name}}</strong> som kursist.</p>{{course_names}}<p>Invitationen udløber <strong>{{expires_at}}</strong>.</p>',
      cta: 'Accepter invitation'
    },
    studentCohortWelcome: {
      subject: 'Du har adgang til et hold',
      body: '<p>Hej,</p><p>Du har nu adgang til <strong>{{cohort_name}}</strong> hos <strong>{{org_name}}</strong>.</p><p>Kontakt din underviser, hvis du oplever problemer.</p><p>Venlig hilsen,<br>{{org_name}}</p>',
      cta: 'Åbn hold'
    },
    studentProvePayment: {
      subject: 'Kun ét trin tilbage',
      body: '<p>Hej {{student_name}},</p><p>Du er et skridt nærmere <strong>{{course_name}}</strong>.</p><p>Send betalingsbevis til <strong>{{teacher_email}}</strong> for at deltage i kurset.</p><p>Vi ses snart i undervisningen.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Hej,</p><p>Målet <strong>{{goal_title}}</strong> i <strong>{{cohort_name}}</strong> hos {{org_name}} kræver din opmærksomhed.</p><p>{{due_status}}</p><p>Din fremgang: <strong>{{completed_count}} af {{required_count}} kurser gennemført</strong>.</p><p>Venlig hilsen,<br>{{org_name}}</p>',
      cta: 'Åbn LMS'
    },
    quizAssigned: {
      subject: 'Du har en quiz, der skal gennemføres',
      body: '<p>Hej,</p><p>Quizzen <strong>{{exercise_title}}</strong> er blevet tildelt dig i <strong>{{course_name}}</strong> hos <strong>{{org_name}}</strong>.</p><p>Venlig hilsen,<br>{{org_name}}</p>',
      cta: 'Tag quizzen'
    },
    sessionReminder: {
      subject: 'Påmindelse: din live-session starter snart',
      body: '<p>Hej,</p><p>Din session <strong>{{session_title}}</strong> i <strong>{{course_name}}</strong> starter <strong>{{when}}</strong>.</p><p><strong>Tid:</strong> {{session_time}}</p><p>Vi ses,<br>{{org_name}}</p>',
      cta: 'Deltag i sessionen'
    },
    sessionUpdated: {
      subject: 'Opdatering: dine sessionsoplysninger er ændret',
      body: '<p>Hej,</p><p>Sessionen <strong>{{session_title}}</strong> i <strong>{{course_name}}</strong> er blevet opdateret.</p><p><strong>Nyt tidspunkt:</strong> {{session_time}}</p><p>Den vedhæftede kalenderinvitation opdaterer begivenheden.</p><p>Venlig hilsen,<br>{{org_name}}</p>',
      cta: 'Deltag i sessionen'
    },
    submissionGraded: {
      subject: 'Din opgave er blevet opdateret',
      body: '<p>Hej {{student_name}},</p><p>Status for <strong>{{exercise_title}}</strong> på kurset <strong>{{course_name}}</strong> er nu <strong>{{status}}</strong>.</p><p><strong>Din score:</strong> {{score}}</p><p>Denne øvelse hører til lektionen <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Åbn øvelse',
      ctaWhenScored: 'Se dit resultat'
    },
    newsfeedPost: {
      subject: 'Nyt opslag i kurset',
      body: '<p><strong>{{teacher_name}}</strong> har skrevet et opslag i <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Se opslag'
    }
  }
};

const it: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Tutti i diritti riservati.',
    website: 'Sito web',
    terms: 'Termini',
    privacy: 'Privacy',
    poweredBy: 'Realizzato con ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Sei invitato a iscriverti a un corso',
      body: '<p>Ciao,</p><p>Sei stato invitato a iscriverti a <strong>{{course_name}}</strong> su {{org_name}}.</p><p>Questo invito scade il <strong>{{expires_at}}</strong>.</p>',
      cta: 'Iscriviti al corso'
    },
    studentCourseWelcome: {
      subject: 'Hai accesso a {{course_name}}',
      body: '<p>Ciao,</p><p>Ora hai accesso a <strong>{{course_name}}</strong> in <strong>{{org_name}}</strong>.</p><p>Se hai problemi, contatta il tuo istruttore.</p><p>A presto,<br>{{org_name}}</p>',
      cta: 'Apri il corso'
    },
    studentCourseCompletion: {
      subject: 'Congratulazioni — hai completato i requisiti del corso',
      body: '<p>Ciao {{student_name}},</p><p>Congratulazioni! Hai soddisfatto i requisiti di completamento di <strong>{{course_name}}</strong>.</p>{{course_message}}<p>A presto,<br>{{org_name}}</p>',
      cta: 'Vedi il certificato'
    },
    studentOrgInvite: {
      subject: 'Sei stato invitato a unirti come studente',
      body: '<p>Ciao,</p><p>Sei stato invitato a unirti a <strong>{{org_name}}</strong> come studente.</p>{{course_names}}<p>Questo invito scade il <strong>{{expires_at}}</strong>.</p>',
      cta: "Accetta l'invito"
    },
    studentCohortWelcome: {
      subject: 'Hai accesso a un gruppo',
      body: '<p>Ciao,</p><p>Ora hai accesso a <strong>{{cohort_name}}</strong> in <strong>{{org_name}}</strong>.</p><p>Se hai problemi, contatta il tuo istruttore.</p><p>A presto,<br>{{org_name}}</p>',
      cta: 'Apri il gruppo'
    },
    studentProvePayment: {
      subject: 'Manca solo un passaggio',
      body: "<p>Ciao {{student_name}},</p><p>Sei a un passo dall'iscriverti a <strong>{{course_name}}</strong>.</p><p>Invia la prova di pagamento a <strong>{{teacher_email}}</strong> per iscriverti al corso.</p><p>A presto in classe.</p><p>{{org_name}}</p>"
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: "<p>Ciao,</p><p>L'obiettivo <strong>{{goal_title}}</strong> in <strong>{{cohort_name}}</strong> su {{org_name}} richiede la tua attenzione.</p><p>{{due_status}}</p><p>I tuoi progressi: <strong>{{completed_count}} di {{required_count}} corsi completati</strong>.</p><p>A presto,<br>{{org_name}}</p>",
      cta: "Apri l'LMS"
    },
    quizAssigned: {
      subject: 'Hai un quiz da completare',
      body: '<p>Ciao,</p><p>Ti è stato assegnato un quiz — <strong>{{exercise_title}}</strong> — in <strong>{{course_name}}</strong> su <strong>{{org_name}}</strong>.</p><p>A presto,<br>{{org_name}}</p>',
      cta: 'Svolgi il quiz'
    },
    sessionReminder: {
      subject: 'Promemoria: la tua sessione live sta per iniziare',
      body: '<p>Ciao,</p><p>La sessione live <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> inizia <strong>{{when}}</strong>.</p><p><strong>Quando:</strong> {{session_time}}</p><p>Ci vediamo là,<br>{{org_name}}</p>',
      cta: 'Partecipa alla sessione'
    },
    sessionUpdated: {
      subject: 'Aggiornamento: i dettagli della sessione live sono cambiati',
      body: "<p>Ciao,</p><p>La sessione live <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> è stata aggiornata.</p><p><strong>Nuovo orario:</strong> {{session_time}}</p><p>L'invito del calendario in allegato aggiornerà l'evento sul tuo calendario.</p><p>A presto,<br>{{org_name}}</p>",
      cta: 'Partecipa alla sessione'
    },
    submissionGraded: {
      subject: "La tua consegna dell'esercizio è stata aggiornata",
      body: '<p>Ciao {{student_name}},</p><p>Lo stato della tua consegna per <strong>{{exercise_title}}</strong> in <strong>{{course_name}}</strong> è ora <strong>{{status}}</strong>.</p><p><strong>Il tuo punteggio:</strong> {{score}}</p><p>Questo esercizio fa parte della lezione <strong>{{lesson_title}}</strong>.</p>',
      cta: "Apri l'esercizio",
      ctaWhenScored: 'Vedi il tuo risultato'
    },
    newsfeedPost: {
      subject: 'Nuovo post nel corso',
      body: '<p><strong>{{teacher_name}}</strong> ha pubblicato un post in un corso che stai frequentando: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Vedi il post'
    }
  }
};

const tr: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Tüm hakları saklıdır.',
    website: 'Web sitesi',
    terms: 'Koşullar',
    privacy: 'Gizlilik',
    poweredBy: 'ClassroomIO tarafından desteklenmektedir'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Bir kursa katılmaya davet edildiniz',
      body: '<p>Merhaba,</p><p>{{org_name}} bünyesindeki <strong>{{course_name}}</strong> kursuna davet edildiniz.</p><p>Bu davet <strong>{{expires_at}}</strong> tarihinde sona erer.</p>',
      cta: 'Kursa katıl'
    },
    studentCourseWelcome: {
      subject: '{{course_name}} kursuna erişiminiz var',
      body: '<p>Merhaba,</p><p><strong>{{org_name}}</strong> bünyesindeki <strong>{{course_name}}</strong> kursuna artık erişebilirsiniz.</p><p>Bir sorun yaşarsanız eğitmeninizle iletişime geçin.</p><p>Sevgiler,<br>{{org_name}}</p>',
      cta: 'Kursu aç'
    },
    studentCourseCompletion: {
      subject: 'Tebrikler — kursu tamamladınız',
      body: '<p>Merhaba {{student_name}},</p><p>Tebrikler! <strong>{{course_name}}</strong> kursunun tamamlama koşullarını yerine getirdiniz.</p>{{course_message}}<p>Sevgiler,<br>{{org_name}}</p>',
      cta: 'Sertifikayı görüntüle'
    },
    studentOrgInvite: {
      subject: 'Öğrenci olarak katılmaya davet edildiniz',
      body: '<p>Merhaba,</p><p><strong>{{org_name}}</strong> kuruluşuna öğrenci olarak davet edildiniz.</p>{{course_names}}<p>Bu davet <strong>{{expires_at}}</strong> tarihinde sona erer.</p>',
      cta: 'Daveti kabul et'
    },
    studentCohortWelcome: {
      subject: 'Bir gruba erişiminiz var',
      body: '<p>Merhaba,</p><p><strong>{{org_name}}</strong> bünyesindeki <strong>{{cohort_name}}</strong> grubuna artık erişebilirsiniz.</p><p>Bir sorun yaşarsanız eğitmeninizle iletişime geçin.</p><p>Sevgiler,<br>{{org_name}}</p>',
      cta: 'Grubu aç'
    },
    studentProvePayment: {
      subject: 'Son bir adım kaldı',
      body: '<p>Merhaba {{student_name}},</p><p><strong>{{course_name}}</strong> kursuna katılmaya bir adım daha yaklaştınız.</p><p>Kursa katılmak için ödeme belgenizi <strong>{{teacher_email}}</strong> adresine gönderin.</p><p>Derste görüşmek üzere.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Merhaba,</p><p>{{org_name}} bünyesindeki <strong>{{cohort_name}}</strong> grubunda yer alan <strong>{{goal_title}}</strong> hedefi ilginizi bekliyor.</p><p>{{due_status}}</p><p>İlerlemeniz: <strong>{{required_count}} kurstan {{completed_count}} tanesi tamamlandı</strong>.</p><p>Sevgiler,<br>{{org_name}}</p>',
      cta: 'LMS’yi aç'
    },
    quizAssigned: {
      subject: 'Tamamlamanız gereken bir sınav var',
      body: '<p>Merhaba,</p><p><strong>{{org_name}}</strong> bünyesindeki <strong>{{course_name}}</strong> kursunda <strong>{{exercise_title}}</strong> sınavı size atandı.</p><p>Sevgiler,<br>{{org_name}}</p>',
      cta: 'Sınavı başlat'
    },
    sessionReminder: {
      subject: 'Hatırlatma: canlı oturumunuz yaklaşıyor',
      body: '<p>Merhaba,</p><p><strong>{{course_name}}</strong> kursundaki <strong>{{session_title}}</strong> oturumu <strong>{{when}}</strong> başlayacak.</p><p><strong>Zaman:</strong> {{session_time}}</p><p>Görüşmek üzere,<br>{{org_name}}</p>',
      cta: 'Oturuma katıl'
    },
    sessionUpdated: {
      subject: 'Güncelleme: canlı oturum bilgileriniz değişti',
      body: '<p>Merhaba,</p><p><strong>{{course_name}}</strong> kursundaki <strong>{{session_title}}</strong> oturumu güncellendi.</p><p><strong>Yeni zaman:</strong> {{session_time}}</p><p>Ekli takvim daveti etkinliğinizi güncelleyecek.</p><p>Sevgiler,<br>{{org_name}}</p>',
      cta: 'Oturuma katıl'
    },
    submissionGraded: {
      subject: 'Gönderiniz güncellendi',
      body: '<p>Merhaba {{student_name}},</p><p><strong>{{course_name}}</strong> kursundaki <strong>{{exercise_title}}</strong> gönderinizin durumu artık <strong>{{status}}</strong>.</p><p><strong>Puanınız:</strong> {{score}}</p><p>Bu alıştırma <strong>{{lesson_title}}</strong> dersine aittir.</p>',
      cta: 'Alıştırmayı aç',
      ctaWhenScored: 'Sonucunuzu görüntüleyin'
    },
    newsfeedPost: {
      subject: 'Kursta yeni gönderi',
      body: '<p><strong>{{teacher_name}}</strong>, <strong>{{course_name}}</strong> kursunda bir gönderi paylaştı.</p>{{post_content}}',
      cta: 'Gönderiyi görüntüle'
    }
  }
};

const ja: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: '無断転載を禁じます。',
    website: 'ウェブサイト',
    terms: '利用規約',
    privacy: 'プライバシー',
    poweredBy: 'ClassroomIO 提供'
  },
  templates: {
    studentCourseInvite: {
      subject: 'コースへの招待が届いています',
      body: '<p>こんにちは。</p><p>{{org_name}} の <strong>{{course_name}}</strong> に招待されました。</p><p>この招待の有効期限は <strong>{{expires_at}}</strong> です。</p>',
      cta: 'コースに参加'
    },
    studentCourseWelcome: {
      subject: '{{course_name}} にアクセスできるようになりました',
      body: '<p>こんにちは。</p><p><strong>{{org_name}}</strong> の <strong>{{course_name}}</strong> にアクセスできるようになりました。</p><p>問題がある場合は、講師にお問い合わせください。</p><p>よろしくお願いいたします。<br>{{org_name}}</p>',
      cta: 'コースを開く'
    },
    studentCourseCompletion: {
      subject: 'おめでとうございます — コースの修了要件を満たしました',
      body: '<p>{{student_name}} さん</p><p>おめでとうございます！<strong>{{course_name}}</strong> の修了要件を満たしました。</p>{{course_message}}<p>よろしくお願いいたします。<br>{{org_name}}</p>',
      cta: '修了証を見る'
    },
    studentOrgInvite: {
      subject: '受講者として招待されました',
      body: '<p>こんにちは。</p><p><strong>{{org_name}}</strong> に受講者として招待されました。</p>{{course_names}}<p>この招待の有効期限は <strong>{{expires_at}}</strong> です。</p>',
      cta: '招待を承諾'
    },
    studentCohortWelcome: {
      subject: 'コホートにアクセスできるようになりました',
      body: '<p>こんにちは。</p><p><strong>{{org_name}}</strong> の <strong>{{cohort_name}}</strong> にアクセスできるようになりました。</p><p>問題がある場合は、講師にお問い合わせください。</p><p>よろしくお願いいたします。<br>{{org_name}}</p>',
      cta: 'コホートを開く'
    },
    studentProvePayment: {
      subject: 'あと 1 ステップです',
      body: '<p>{{student_name}} さん</p><p><strong>{{course_name}}</strong> への参加まであと 1 ステップです。</p><p>コースに参加するには、支払いの証明を <strong>{{teacher_email}}</strong> に送ってください。</p><p>授業でお会いできるのを楽しみにしています。</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>こんにちは。</p><p>{{org_name}} の <strong>{{cohort_name}}</strong> にある目標 <strong>{{goal_title}}</strong> の対応が必要です。</p><p>{{due_status}}</p><p>進捗: <strong>{{required_count}} コース中 {{completed_count}} コース完了</strong></p><p>よろしくお願いいたします。<br>{{org_name}}</p>',
      cta: 'LMS を開く'
    },
    quizAssigned: {
      subject: '受けるべきクイズがあります',
      body: '<p>こんにちは。</p><p><strong>{{org_name}}</strong> の <strong>{{course_name}}</strong> で、クイズ <strong>{{exercise_title}}</strong> が割り当てられました。</p><p>よろしくお願いいたします。<br>{{org_name}}</p>',
      cta: 'クイズを受ける'
    },
    sessionReminder: {
      subject: 'リマインダー: ライブセッションがまもなく始まります',
      body: '<p>こんにちは。</p><p><strong>{{course_name}}</strong> のライブセッション <strong>{{session_title}}</strong> は <strong>{{when}}</strong> に始まります。</p><p><strong>日時:</strong> {{session_time}}</p><p>お会いできるのを楽しみにしています。<br>{{org_name}}</p>',
      cta: 'セッションに参加'
    },
    sessionUpdated: {
      subject: '更新: ライブセッションの詳細が変更されました',
      body: '<p>こんにちは。</p><p><strong>{{course_name}}</strong> のライブセッション <strong>{{session_title}}</strong> が更新されました。</p><p><strong>新しい日時:</strong> {{session_time}}</p><p>添付のカレンダー招待で、カレンダーの予定が更新されます。</p><p>よろしくお願いいたします。<br>{{org_name}}</p>',
      cta: 'セッションに参加'
    },
    submissionGraded: {
      subject: '演習の提出物が更新されました',
      body: '<p>{{student_name}} さん</p><p><strong>{{course_name}}</strong> の <strong>{{exercise_title}}</strong> の提出物のステータスが <strong>{{status}}</strong> になりました。</p><p><strong>スコア:</strong> {{score}}</p><p>この演習はレッスン <strong>{{lesson_title}}</strong> の一部です。</p>',
      cta: '演習を開く',
      ctaWhenScored: '結果を見る'
    },
    newsfeedPost: {
      subject: 'コースに新しい投稿があります',
      body: '<p><strong>{{teacher_name}}</strong> さんが、受講中のコース <strong>{{course_name}}</strong> に投稿しました。</p>{{post_content}}',
      cta: '投稿を見る'
    }
  }
};

const ar: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'جميع الحقوق محفوظة.',
    website: 'الموقع الإلكتروني',
    terms: 'الشروط',
    privacy: 'الخصوصية',
    poweredBy: 'مدعوم من ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'تمت دعوتك للانضمام إلى دورة',
      body: '<p>مرحبًا،</p><p>تمت دعوتك للانضمام إلى <strong>{{course_name}}</strong> على {{org_name}}.</p><p>تنتهي صلاحية هذه الدعوة في <strong>{{expires_at}}</strong>.</p>',
      cta: 'الانضمام إلى الدورة'
    },
    studentCourseWelcome: {
      subject: 'أصبح بإمكانك الوصول إلى {{course_name}}',
      body: '<p>مرحبًا،</p><p>أصبح بإمكانك الآن الوصول إلى <strong>{{course_name}}</strong> في <strong>{{org_name}}</strong>.</p><p>إذا واجهتك أي مشكلة، فتواصل مع مدرّبك.</p><p>مع أطيب التحيات،<br>{{org_name}}</p>',
      cta: 'فتح الدورة'
    },
    studentCourseCompletion: {
      subject: 'تهانينا — لقد أنجزت متطلبات الدورة',
      body: '<p>مرحبًا {{student_name}}،</p><p>تهانينا! لقد استوفيت متطلبات إكمال <strong>{{course_name}}</strong>.</p>{{course_message}}<p>مع أطيب التحيات،<br>{{org_name}}</p>',
      cta: 'عرض الشهادة'
    },
    studentOrgInvite: {
      subject: 'تمت دعوتك للانضمام كطالب',
      body: '<p>مرحبًا،</p><p>تمت دعوتك للانضمام إلى <strong>{{org_name}}</strong> كطالب.</p>{{course_names}}<p>تنتهي صلاحية هذه الدعوة في <strong>{{expires_at}}</strong>.</p>',
      cta: 'قبول الدعوة'
    },
    studentCohortWelcome: {
      subject: 'أصبح بإمكانك الوصول إلى دفعة دراسية',
      body: '<p>مرحبًا،</p><p>أصبح بإمكانك الآن الوصول إلى <strong>{{cohort_name}}</strong> في <strong>{{org_name}}</strong>.</p><p>إذا واجهتك أي مشكلة، فتواصل مع مدرّبك.</p><p>مع أطيب التحيات،<br>{{org_name}}</p>',
      cta: 'فتح الدفعة'
    },
    studentProvePayment: {
      subject: 'تبقّت خطوة واحدة',
      body: '<p>مرحبًا {{student_name}}،</p><p>أنت على بُعد خطوة واحدة من الانضمام إلى <strong>{{course_name}}</strong>.</p><p>يرجى إرسال إثبات الدفع إلى <strong>{{teacher_email}}</strong> للانضمام إلى الدورة.</p><p>نتحدث قريبًا ونراك في الدورة.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>مرحبًا،</p><p>الهدف <strong>{{goal_title}}</strong> في <strong>{{cohort_name}}</strong> لدى {{org_name}} يحتاج إلى اهتمامك.</p><p>{{due_status}}</p><p>تقدّمك: <strong>تم إكمال {{completed_count}} من {{required_count}} دورات</strong>.</p><p>مع أطيب التحيات،<br>{{org_name}}</p>',
      cta: 'فتح المنصة'
    },
    quizAssigned: {
      subject: 'لديك اختبار قصير لإكماله',
      body: '<p>مرحبًا،</p><p>تم تكليفك باختبار قصير — <strong>{{exercise_title}}</strong> — في <strong>{{course_name}}</strong> لدى <strong>{{org_name}}</strong>.</p><p>مع أطيب التحيات،<br>{{org_name}}</p>',
      cta: 'بدء الاختبار'
    },
    sessionReminder: {
      subject: 'تذكير: جلستك المباشرة تقترب',
      body: '<p>مرحبًا،</p><p>جلستك المباشرة <strong>{{session_title}}</strong> في <strong>{{course_name}}</strong> تبدأ <strong>{{when}}</strong>.</p><p><strong>الموعد:</strong> {{session_time}}</p><p>نراك هناك،<br>{{org_name}}</p>',
      cta: 'الانضمام إلى الجلسة'
    },
    sessionUpdated: {
      subject: 'تحديث: تغيّرت تفاصيل جلستك المباشرة',
      body: '<p>مرحبًا،</p><p>تم تحديث الجلسة المباشرة <strong>{{session_title}}</strong> في <strong>{{course_name}}</strong>.</p><p><strong>الموعد الجديد:</strong> {{session_time}}</p><p>ستؤدي دعوة التقويم المرفقة إلى تحديث الحدث في تقويمك.</p><p>مع أطيب التحيات،<br>{{org_name}}</p>',
      cta: 'الانضمام إلى الجلسة'
    },
    submissionGraded: {
      subject: 'تم تحديث تسليمك للتمرين',
      body: '<p>مرحبًا {{student_name}}،</p><p>أصبحت حالة تسليمك للتمرين <strong>{{exercise_title}}</strong> في <strong>{{course_name}}</strong> الآن <strong>{{status}}</strong>.</p><p><strong>درجتك:</strong> {{score}}</p><p>هذا التمرين جزء من الدرس <strong>{{lesson_title}}</strong>.</p>',
      cta: 'فتح التمرين',
      ctaWhenScored: 'عرض نتيجتك'
    },
    newsfeedPost: {
      subject: 'منشور جديد في الدورة',
      body: '<p>نشر <strong>{{teacher_name}}</strong> منشورًا في دورة تدرسها: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'عرض المنشور'
    }
  }
};

const bn: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'সর্বস্বত্ব সংরক্ষিত।',
    website: 'ওয়েবসাইট',
    terms: 'শর্তাবলি',
    privacy: 'গোপনীয়তা',
    poweredBy: 'ClassroomIO দ্বারা চালিত'
  },
  templates: {
    studentCourseInvite: {
      subject: 'আপনাকে একটি কোর্সে যোগ দেওয়ার আমন্ত্রণ জানানো হয়েছে',
      body: '<p>আসসালামু আলাইকুম,</p><p>{{org_name}}-এ <strong>{{course_name}}</strong> কোর্সে যোগ দিতে আপনাকে আমন্ত্রণ জানানো হয়েছে।</p><p>এই আমন্ত্রণের মেয়াদ শেষ হবে <strong>{{expires_at}}</strong>।</p>',
      cta: 'কোর্সে যোগ দিন'
    },
    studentCourseWelcome: {
      subject: 'আপনি {{course_name}} কোর্সে প্রবেশাধিকার পেয়েছেন',
      body: '<p>আসসালামু আলাইকুম,</p><p>আপনি এখন <strong>{{org_name}}</strong>-এর <strong>{{course_name}}</strong> কোর্সে প্রবেশ করতে পারবেন।</p><p>কোনো সমস্যা হলে আপনার প্রশিক্ষকের সঙ্গে যোগাযোগ করুন।</p><p>শুভেচ্ছান্তে,<br>{{org_name}}</p>',
      cta: 'কোর্স খুলুন'
    },
    studentCourseCompletion: {
      subject: 'অভিনন্দন — আপনি কোর্সের শর্তগুলো পূরণ করেছেন',
      body: '<p>প্রিয় {{student_name}},</p><p>অভিনন্দন! আপনি <strong>{{course_name}}</strong> কোর্সের সমাপ্তির শর্তগুলো পূরণ করেছেন।</p>{{course_message}}<p>শুভেচ্ছান্তে,<br>{{org_name}}</p>',
      cta: 'সনদ দেখুন'
    },
    studentOrgInvite: {
      subject: 'শিক্ষার্থী হিসেবে যোগ দিতে আপনাকে আমন্ত্রণ জানানো হয়েছে',
      body: '<p>আসসালামু আলাইকুম,</p><p><strong>{{org_name}}</strong>-এ শিক্ষার্থী হিসেবে যোগ দিতে আপনাকে আমন্ত্রণ জানানো হয়েছে।</p>{{course_names}}<p>এই আমন্ত্রণের মেয়াদ শেষ হবে <strong>{{expires_at}}</strong>।</p>',
      cta: 'আমন্ত্রণ গ্রহণ করুন'
    },
    studentCohortWelcome: {
      subject: 'আপনি একটি কোহর্টে প্রবেশাধিকার পেয়েছেন',
      body: '<p>আসসালামু আলাইকুম,</p><p>আপনি এখন <strong>{{org_name}}</strong>-এর <strong>{{cohort_name}}</strong> কোহর্টে প্রবেশ করতে পারবেন।</p><p>কোনো সমস্যা হলে আপনার প্রশিক্ষকের সঙ্গে যোগাযোগ করুন।</p><p>শুভেচ্ছান্তে,<br>{{org_name}}</p>',
      cta: 'কোহর্ট খুলুন'
    },
    studentProvePayment: {
      subject: 'আর মাত্র একটি ধাপ বাকি',
      body: '<p>প্রিয় {{student_name}},</p><p>আপনি <strong>{{course_name}}</strong> কোর্সে যোগ দেওয়ার আর একধাপ কাছে।</p><p>কোর্সে যোগ দিতে অনুগ্রহ করে আপনার পেমেন্টের প্রমাণ <strong>{{teacher_email}}</strong> ঠিকানায় পাঠান।</p><p>শীঘ্রই কথা হবে, ক্লাসে দেখা হবে।</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>আসসালামু আলাইকুম,</p><p>{{org_name}}-এর <strong>{{cohort_name}}</strong>-এর লক্ষ্য <strong>{{goal_title}}</strong>-এর জন্য আপনার মনোযোগ প্রয়োজন।</p><p>{{due_status}}</p><p>আপনার অগ্রগতি: <strong>{{required_count}}টির মধ্যে {{completed_count}}টি কোর্স সম্পন্ন</strong>।</p><p>শুভেচ্ছান্তে,<br>{{org_name}}</p>',
      cta: 'LMS খুলুন'
    },
    quizAssigned: {
      subject: 'আপনার একটি কুইজ সম্পন্ন করার আছে',
      body: '<p>আসসালামু আলাইকুম,</p><p><strong>{{org_name}}</strong>-এর <strong>{{course_name}}</strong> কোর্সে আপনাকে একটি কুইজ — <strong>{{exercise_title}}</strong> — দেওয়া হয়েছে।</p><p>শুভেচ্ছান্তে,<br>{{org_name}}</p>',
      cta: 'কুইজ দিন'
    },
    sessionReminder: {
      subject: 'অনুস্মারক: আপনার লাইভ সেশন শীঘ্রই শুরু হবে',
      body: '<p>আসসালামু আলাইকুম,</p><p><strong>{{course_name}}</strong> কোর্সের লাইভ সেশন <strong>{{session_title}}</strong> শুরু হবে <strong>{{when}}</strong>।</p><p><strong>সময়:</strong> {{session_time}}</p><p>সেখানে দেখা হবে,<br>{{org_name}}</p>',
      cta: 'সেশনে যোগ দিন'
    },
    sessionUpdated: {
      subject: 'হালনাগাদ: আপনার লাইভ সেশনের তথ্য পরিবর্তিত হয়েছে',
      body: '<p>আসসালামু আলাইকুম,</p><p><strong>{{course_name}}</strong> কোর্সের লাইভ সেশন <strong>{{session_title}}</strong> হালনাগাদ করা হয়েছে।</p><p><strong>নতুন সময়:</strong> {{session_time}}</p><p>সংযুক্ত ক্যালেন্ডার আমন্ত্রণটি আপনার ক্যালেন্ডারের ইভেন্ট হালনাগাদ করবে।</p><p>শুভেচ্ছান্তে,<br>{{org_name}}</p>',
      cta: 'সেশনে যোগ দিন'
    },
    submissionGraded: {
      subject: 'আপনার এক্সারসাইজ জমা হালনাগাদ করা হয়েছে',
      body: '<p>প্রিয় {{student_name}},</p><p><strong>{{course_name}}</strong> কোর্সের <strong>{{exercise_title}}</strong> এক্সারসাইজে আপনার জমার অবস্থা এখন <strong>{{status}}</strong>।</p><p><strong>আপনার স্কোর:</strong> {{score}}</p><p>এই এক্সারসাইজটি <strong>{{lesson_title}}</strong> পাঠের অংশ।</p>',
      cta: 'এক্সারসাইজ খুলুন',
      ctaWhenScored: 'আপনার ফলাফল দেখুন'
    },
    newsfeedPost: {
      subject: 'কোর্সে নতুন পোস্ট',
      body: '<p>আপনি যে কোর্সটি করছেন, সেই <strong>{{course_name}}</strong> কোর্সে <strong>{{teacher_name}}</strong> একটি পোস্ট করেছেন।</p>{{post_content}}',
      cta: 'পোস্ট দেখুন'
    }
  }
};

const fa: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'تمامی حقوق محفوظ است.',
    website: 'وب‌سایت',
    terms: 'شرایط',
    privacy: 'حریم خصوصی',
    poweredBy: 'قدرت‌گرفته از ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'شما به یک دوره دعوت شده‌اید',
      body: '<p>سلام،</p><p>شما برای پیوستن به <strong>{{course_name}}</strong> در {{org_name}} دعوت شده‌اید.</p><p>این دعوت‌نامه در <strong>{{expires_at}}</strong> منقضی می‌شود.</p>',
      cta: 'پیوستن به دوره'
    },
    studentCourseWelcome: {
      subject: 'شما به {{course_name}} دسترسی دارید',
      body: '<p>سلام،</p><p>اکنون به <strong>{{course_name}}</strong> در <strong>{{org_name}}</strong> دسترسی دارید.</p><p>در صورت بروز هرگونه مشکل، با مدرس خود تماس بگیرید.</p><p>با احترام،<br>{{org_name}}</p>',
      cta: 'باز کردن دوره'
    },
    studentCourseCompletion: {
      subject: 'تبریک — شما شرایط تکمیل دوره را کسب کردید',
      body: '<p>سلام {{student_name}}،</p><p>تبریک! شما شرایط تکمیل <strong>{{course_name}}</strong> را کسب کرده‌اید.</p>{{course_message}}<p>با احترام،<br>{{org_name}}</p>',
      cta: 'مشاهده گواهینامه'
    },
    studentOrgInvite: {
      subject: 'شما به عنوان دانشجو دعوت شده‌اید',
      body: '<p>سلام،</p><p>شما برای پیوستن به <strong>{{org_name}}</strong> به عنوان دانشجو دعوت شده‌اید.</p>{{course_names}}<p>این دعوت‌نامه در <strong>{{expires_at}}</strong> منقضی می‌شود.</p>',
      cta: 'پذیرش دعوت'
    },
    studentCohortWelcome: {
      subject: 'شما به یک گروه آموزشی دسترسی دارید',
      body: '<p>سلام،</p><p>اکنون به <strong>{{cohort_name}}</strong> در <strong>{{org_name}}</strong> دسترسی دارید.</p><p>در صورت بروز هرگونه مشکل، با مدرس خود تماس بگیرید.</p><p>با احترام،<br>{{org_name}}</p>',
      cta: 'باز کردن گروه آموزشی'
    },
    studentProvePayment: {
      subject: 'فقط یک مرحله دیگر مانده است',
      body: '<p>سلام {{student_name}}،</p><p>شما یک قدم به پیوستن به <strong>{{course_name}}</strong> نزدیک‌تر شده‌اید.</p><p>لطفاً برای پیوستن به دوره، رسید پرداخت خود را به <strong>{{teacher_email}}</strong> ارسال کنید.</p><p>به زودی در کلاس می‌بینیمتان.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>سلام،</p><p>هدف <strong>{{goal_title}}</strong> در <strong>{{cohort_name}}</strong> از {{org_name}} به توجه شما نیاز دارد.</p><p>{{due_status}}</p><p>پیشرفت شما: <strong>{{completed_count}} از {{required_count}} دوره تکمیل شده است</strong>.</p><p>با احترام،<br>{{org_name}}</p>',
      cta: 'باز کردن سامانه یادگیری'
    },
    quizAssigned: {
      subject: 'یک آزمون برای انجام دادن دارید',
      body: '<p>سلام،</p><p>آزمون <strong>{{exercise_title}}</strong> در <strong>{{course_name}}</strong> از <strong>{{org_name}}</strong> به شما اختصاص داده شده است.</p><p>با احترام،<br>{{org_name}}</p>',
      cta: 'شروع آزمون'
    },
    sessionReminder: {
      subject: 'یادآوری: جلسه زنده شما در راه است',
      body: '<p>سلام،</p><p>جلسه زنده <strong>{{session_title}}</strong> در <strong>{{course_name}}</strong> <strong>{{when}}</strong> آغاز می‌شود.</p><p><strong>زمان:</strong> {{session_time}}</p><p>آنجا می‌بینیمتان،<br>{{org_name}}</p>',
      cta: 'پیوستن به جلسه'
    },
    sessionUpdated: {
      subject: 'به‌روزرسانی: جزئیات جلسه زنده شما تغییر کرد',
      body: '<p>سلام،</p><p>جلسه زنده <strong>{{session_title}}</strong> در <strong>{{course_name}}</strong> به‌روزرسانی شد.</p><p><strong>زمان جدید:</strong> {{session_time}}</p><p>دعوت‌نامه تقویم پیوست‌شده، رویداد را در تقویم شما به‌روز می‌کند.</p><p>با احترام،<br>{{org_name}}</p>',
      cta: 'پیوستن به جلسه'
    },
    submissionGraded: {
      subject: 'ارسال تمرین شما به‌روزرسانی شد',
      body: '<p>سلام {{student_name}}،</p><p>وضعیت ارسال شما برای <strong>{{exercise_title}}</strong> در <strong>{{course_name}}</strong> اکنون <strong>{{status}}</strong> است.</p><p><strong>نمره شما:</strong> {{score}}</p><p>این تمرین بخشی از درس <strong>{{lesson_title}}</strong> است.</p>',
      cta: 'باز کردن تمرین',
      ctaWhenScored: 'مشاهده نتیجه'
    },
    newsfeedPost: {
      subject: 'پست جدید در دوره',
      body: '<p><strong>{{teacher_name}}</strong> در دوره‌ای که در آن شرکت دارید پستی منتشر کرد: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'مشاهده پست'
    }
  }
};

const id: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Semua hak dilindungi.',
    website: 'Situs web',
    terms: 'Ketentuan',
    privacy: 'Privasi',
    poweredBy: 'Didukung oleh ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Anda diundang untuk bergabung ke sebuah kursus',
      body: '<p>Halo,</p><p>Anda diundang untuk bergabung ke <strong>{{course_name}}</strong> di {{org_name}}.</p><p>Undangan ini berlaku hingga <strong>{{expires_at}}</strong>.</p>',
      cta: 'Gabung ke kursus'
    },
    studentCourseWelcome: {
      subject: 'Anda kini punya akses ke {{course_name}}',
      body: '<p>Halo,</p><p>Anda kini memiliki akses ke <strong>{{course_name}}</strong> di <strong>{{org_name}}</strong>.</p><p>Jika mengalami kendala, silakan hubungi instruktur Anda.</p><p>Salam hangat,<br>{{org_name}}</p>',
      cta: 'Buka kursus'
    },
    studentCourseCompletion: {
      subject: 'Selamat — Anda telah menyelesaikan persyaratan kursus',
      body: '<p>Halo {{student_name}},</p><p>Selamat! Anda telah memenuhi persyaratan penyelesaian untuk <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Salam hangat,<br>{{org_name}}</p>',
      cta: 'Lihat sertifikat'
    },
    studentOrgInvite: {
      subject: 'Anda diundang untuk bergabung sebagai siswa',
      body: '<p>Halo,</p><p>Anda diundang untuk bergabung ke <strong>{{org_name}}</strong> sebagai siswa.</p>{{course_names}}<p>Undangan ini berlaku hingga <strong>{{expires_at}}</strong>.</p>',
      cta: 'Terima undangan'
    },
    studentCohortWelcome: {
      subject: 'Anda kini punya akses ke sebuah kohort',
      body: '<p>Halo,</p><p>Anda kini memiliki akses ke <strong>{{cohort_name}}</strong> di <strong>{{org_name}}</strong>.</p><p>Jika mengalami kendala, silakan hubungi instruktur Anda.</p><p>Salam hangat,<br>{{org_name}}</p>',
      cta: 'Buka kohort'
    },
    studentProvePayment: {
      subject: 'Tinggal satu langkah lagi',
      body: '<p>Halo {{student_name}},</p><p>Anda tinggal selangkah lagi untuk bergabung ke <strong>{{course_name}}</strong>.</p><p>Silakan kirim bukti pembayaran Anda ke <strong>{{teacher_email}}</strong> untuk bergabung ke kursus.</p><p>Sampai jumpa di kelas.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Halo,</p><p>Target <strong>{{goal_title}}</strong> di <strong>{{cohort_name}}</strong> pada {{org_name}} memerlukan perhatian Anda.</p><p>{{due_status}}</p><p>Kemajuan Anda: <strong>{{completed_count}} dari {{required_count}} kursus selesai</strong>.</p><p>Salam hangat,<br>{{org_name}}</p>',
      cta: 'Buka LMS'
    },
    quizAssigned: {
      subject: 'Anda punya kuis yang harus dikerjakan',
      body: '<p>Halo,</p><p>Kuis <strong>{{exercise_title}}</strong> telah ditugaskan kepada Anda di <strong>{{course_name}}</strong> pada <strong>{{org_name}}</strong>.</p><p>Salam hangat,<br>{{org_name}}</p>',
      cta: 'Kerjakan kuis'
    },
    sessionReminder: {
      subject: 'Pengingat: sesi langsung Anda segera dimulai',
      body: '<p>Halo,</p><p>Sesi langsung <strong>{{session_title}}</strong> di <strong>{{course_name}}</strong> akan dimulai <strong>{{when}}</strong>.</p><p><strong>Waktu:</strong> {{session_time}}</p><p>Sampai jumpa di sana,<br>{{org_name}}</p>',
      cta: 'Ikuti sesi'
    },
    sessionUpdated: {
      subject: 'Diperbarui: detail sesi langsung Anda berubah',
      body: '<p>Halo,</p><p>Sesi langsung <strong>{{session_title}}</strong> di <strong>{{course_name}}</strong> telah diperbarui.</p><p><strong>Waktu baru:</strong> {{session_time}}</p><p>Undangan kalender terlampir akan memperbarui acara di kalender Anda.</p><p>Salam hangat,<br>{{org_name}}</p>',
      cta: 'Ikuti sesi'
    },
    submissionGraded: {
      subject: 'Pengumpulan latihan Anda telah diperbarui',
      body: '<p>Halo {{student_name}},</p><p>Status pengumpulan Anda untuk <strong>{{exercise_title}}</strong> di <strong>{{course_name}}</strong> kini <strong>{{status}}</strong>.</p><p><strong>Nilai Anda:</strong> {{score}}</p><p>Latihan ini merupakan bagian dari pelajaran <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Buka latihan',
      ctaWhenScored: 'Lihat hasil Anda'
    },
    newsfeedPost: {
      subject: 'Postingan baru di kursus',
      body: '<p><strong>{{teacher_name}}</strong> membuat postingan di kursus yang sedang Anda ikuti: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Lihat postingan'
    }
  }
};

const ko: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: '모든 권리 보유.',
    website: '웹사이트',
    terms: '이용약관',
    privacy: '개인정보 처리방침',
    poweredBy: 'ClassroomIO 제공'
  },
  templates: {
    studentCourseInvite: {
      subject: '강의에 초대되었습니다',
      body: '<p>안녕하세요,</p><p>{{org_name}}의 <strong>{{course_name}}</strong> 강의에 초대되었습니다.</p><p>이 초대는 <strong>{{expires_at}}</strong>에 만료됩니다.</p>',
      cta: '강의 참여하기'
    },
    studentCourseWelcome: {
      subject: '{{course_name}} 강의를 수강하실 수 있습니다',
      body: '<p>안녕하세요,</p><p>이제 <strong>{{org_name}}</strong>의 <strong>{{course_name}}</strong> 강의를 수강하실 수 있습니다.</p><p>문제가 있으시면 강사에게 문의해 주세요.</p><p>감사합니다.<br>{{org_name}}</p>',
      cta: '강의 열기'
    },
    studentCourseCompletion: {
      subject: '축하합니다. 강의 이수 요건을 충족하셨습니다',
      body: '<p>{{student_name}}님, 안녕하세요.</p><p>축하합니다! <strong>{{course_name}}</strong>의 이수 요건을 충족하셨습니다.</p>{{course_message}}<p>감사합니다.<br>{{org_name}}</p>',
      cta: '수료증 보기'
    },
    studentOrgInvite: {
      subject: '학습자로 초대되었습니다',
      body: '<p>안녕하세요,</p><p><strong>{{org_name}}</strong>에 학습자로 초대되었습니다.</p>{{course_names}}<p>이 초대는 <strong>{{expires_at}}</strong>에 만료됩니다.</p>',
      cta: '초대 수락하기'
    },
    studentCohortWelcome: {
      subject: '코호트에 참여하실 수 있습니다',
      body: '<p>안녕하세요,</p><p>이제 <strong>{{org_name}}</strong>의 <strong>{{cohort_name}}</strong>에 참여하실 수 있습니다.</p><p>문제가 있으시면 강사에게 문의해 주세요.</p><p>감사합니다.<br>{{org_name}}</p>',
      cta: '코호트 열기'
    },
    studentProvePayment: {
      subject: '한 단계만 남았습니다',
      body: '<p>{{student_name}}님, 안녕하세요.</p><p><strong>{{course_name}}</strong> 참여까지 한 걸음 남았습니다.</p><p>강의에 참여하시려면 결제 증빙을 <strong>{{teacher_email}}</strong>로 보내 주세요.</p><p>곧 수업에서 만나요.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>안녕하세요,</p><p>{{org_name}}의 <strong>{{cohort_name}}</strong>에 있는 목표 <strong>{{goal_title}}</strong>을(를) 확인해 주세요.</p><p>{{due_status}}</p><p>현재 진행 상황: <strong>{{required_count}}개 강의 중 {{completed_count}}개 완료</strong></p><p>감사합니다.<br>{{org_name}}</p>',
      cta: 'LMS 열기'
    },
    quizAssigned: {
      subject: '완료할 퀴즈가 있습니다',
      body: '<p>안녕하세요,</p><p><strong>{{org_name}}</strong>의 <strong>{{course_name}}</strong> 강의에서 퀴즈 <strong>{{exercise_title}}</strong>이(가) 배정되었습니다.</p><p>감사합니다.<br>{{org_name}}</p>',
      cta: '퀴즈 풀기'
    },
    sessionReminder: {
      subject: '알림: 라이브 세션이 곧 시작됩니다',
      body: '<p>안녕하세요,</p><p><strong>{{course_name}}</strong>의 라이브 세션 <strong>{{session_title}}</strong>이(가) <strong>{{when}}</strong> 시작됩니다.</p><p><strong>일시:</strong> {{session_time}}</p><p>세션에서 만나요.<br>{{org_name}}</p>',
      cta: '세션 참여하기'
    },
    sessionUpdated: {
      subject: '변경됨: 라이브 세션 정보가 업데이트되었습니다',
      body: '<p>안녕하세요,</p><p><strong>{{course_name}}</strong>의 라이브 세션 <strong>{{session_title}}</strong>이(가) 변경되었습니다.</p><p><strong>변경된 일시:</strong> {{session_time}}</p><p>첨부된 캘린더 초대를 수락하시면 일정이 자동으로 업데이트됩니다.</p><p>감사합니다.<br>{{org_name}}</p>',
      cta: '세션 참여하기'
    },
    submissionGraded: {
      subject: '연습 문제 제출 상태가 업데이트되었습니다',
      body: '<p>{{student_name}}님, 안녕하세요.</p><p><strong>{{course_name}}</strong>의 <strong>{{exercise_title}}</strong> 제출 상태가 <strong>{{status}}</strong>(으)로 변경되었습니다.</p><p><strong>점수:</strong> {{score}}</p><p>이 연습 문제는 <strong>{{lesson_title}}</strong> 레슨에 포함되어 있습니다.</p>',
      cta: '연습 문제 열기',
      ctaWhenScored: '결과 보기'
    },
    newsfeedPost: {
      subject: '강의에 새 게시글이 있습니다',
      body: '<p><strong>{{teacher_name}}</strong>님이 수강 중인 강의 <strong>{{course_name}}</strong>에 게시글을 올렸습니다.</p>{{post_content}}',
      cta: '게시글 보기'
    }
  }
};

const nl: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Alle rechten voorbehouden.',
    website: 'Website',
    terms: 'Voorwaarden',
    privacy: 'Privacy',
    poweredBy: 'Mogelijk gemaakt door ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Je bent uitgenodigd voor een cursus',
      body: '<p>Hoi,</p><p>Je bent uitgenodigd om deel te nemen aan <strong>{{course_name}}</strong> bij {{org_name}}.</p><p>Deze uitnodiging verloopt op <strong>{{expires_at}}</strong>.</p>',
      cta: 'Cursus volgen'
    },
    studentCourseWelcome: {
      subject: 'Je hebt toegang tot {{course_name}}',
      body: '<p>Hoi,</p><p>Je hebt nu toegang tot <strong>{{course_name}}</strong> bij <strong>{{org_name}}</strong>.</p><p>Loop je ergens tegenaan? Neem dan contact op met je docent.</p><p>Groeten,<br>{{org_name}}</p>',
      cta: 'Cursus openen'
    },
    studentCourseCompletion: {
      subject: 'Gefeliciteerd, je hebt de cursusvereisten voltooid',
      body: '<p>Hoi {{student_name}},</p><p>Gefeliciteerd! Je hebt voldaan aan de voltooiingsvereisten voor <strong>{{course_name}}</strong>.</p>{{course_message}}<p>Groeten,<br>{{org_name}}</p>',
      cta: 'Certificaat bekijken'
    },
    studentOrgInvite: {
      subject: 'Je bent uitgenodigd als student',
      body: '<p>Hoi,</p><p>Je bent uitgenodigd om als student deel te nemen aan <strong>{{org_name}}</strong>.</p>{{course_names}}<p>Deze uitnodiging verloopt op <strong>{{expires_at}}</strong>.</p>',
      cta: 'Uitnodiging accepteren'
    },
    studentCohortWelcome: {
      subject: 'Je hebt toegang tot een cohort',
      body: '<p>Hoi,</p><p>Je hebt nu toegang tot <strong>{{cohort_name}}</strong> bij <strong>{{org_name}}</strong>.</p><p>Loop je ergens tegenaan? Neem dan contact op met je docent.</p><p>Groeten,<br>{{org_name}}</p>',
      cta: 'Cohort openen'
    },
    studentProvePayment: {
      subject: 'Nog één stap te gaan',
      body: '<p>Hoi {{student_name}},</p><p>Je bent nog één stap verwijderd van deelname aan <strong>{{course_name}}</strong>.</p><p>Stuur je betalingsbewijs naar <strong>{{teacher_email}}</strong> om aan de cursus deel te nemen.</p><p>Tot snel en tot in de les.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Hoi,</p><p>Het doel <strong>{{goal_title}}</strong> in <strong>{{cohort_name}}</strong> bij {{org_name}} vraagt om je aandacht.</p><p>{{due_status}}</p><p>Je voortgang: <strong>{{completed_count}} van {{required_count}} cursussen voltooid</strong>.</p><p>Groeten,<br>{{org_name}}</p>',
      cta: 'LMS openen'
    },
    quizAssigned: {
      subject: 'Je hebt een quiz om te maken',
      body: '<p>Hoi,</p><p>Er is een quiz, <strong>{{exercise_title}}</strong>, aan je toegewezen in <strong>{{course_name}}</strong> bij <strong>{{org_name}}</strong>.</p><p>Groeten,<br>{{org_name}}</p>',
      cta: 'Quiz maken'
    },
    sessionReminder: {
      subject: 'Herinnering: je live sessie begint bijna',
      body: '<p>Hoi,</p><p>Je live sessie <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> begint <strong>{{when}}</strong>.</p><p><strong>Wanneer:</strong> {{session_time}}</p><p>Tot dan,<br>{{org_name}}</p>',
      cta: 'Sessie deelnemen'
    },
    sessionUpdated: {
      subject: 'Bijgewerkt: de gegevens van je live sessie zijn gewijzigd',
      body: '<p>Hoi,</p><p>De live sessie <strong>{{session_title}}</strong> in <strong>{{course_name}}</strong> is bijgewerkt.</p><p><strong>Nieuwe tijd:</strong> {{session_time}}</p><p>De bijgevoegde agenda-uitnodiging werkt het evenement in je agenda bij.</p><p>Groeten,<br>{{org_name}}</p>',
      cta: 'Sessie deelnemen'
    },
    submissionGraded: {
      subject: 'Je oefeningsinzending is bijgewerkt',
      body: '<p>Hallo {{student_name}},</p><p>De status van je inzending voor <strong>{{exercise_title}}</strong> in <strong>{{course_name}}</strong> is nu <strong>{{status}}</strong>.</p><p><strong>Je score:</strong> {{score}}</p><p>Deze oefening hoort bij de les <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Oefening openen',
      ctaWhenScored: 'Je resultaat bekijken'
    },
    newsfeedPost: {
      subject: 'Nieuw bericht in cursus',
      body: '<p><strong>{{teacher_name}}</strong> heeft een bericht geplaatst in een cursus die je volgt: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Bericht bekijken'
    }
  }
};

const sk: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Všetky práva vyhradené.',
    website: 'Webová stránka',
    terms: 'Podmienky',
    privacy: 'Ochrana súkromia',
    poweredBy: 'Poháňa ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Boli ste pozvaný do kurzu',
      body: '<p>Dobrý deň,</p><p>Boli ste pozvaný do kurzu <strong>{{course_name}}</strong> v organizácii {{org_name}}.</p><p>Platnosť tejto pozvánky vyprší <strong>{{expires_at}}</strong>.</p>',
      cta: 'Pripojiť sa ku kurzu'
    },
    studentCourseWelcome: {
      subject: 'Máte prístup ku kurzu {{course_name}}',
      body: '<p>Dobrý deň,</p><p>Teraz máte prístup ku kurzu <strong>{{course_name}}</strong> v organizácii <strong>{{org_name}}</strong>.</p><p>Ak narazíte na akýkoľvek problém, obráťte sa na svojho lektora.</p><p>S pozdravom,<br>{{org_name}}</p>',
      cta: 'Otvoriť kurz'
    },
    studentCourseCompletion: {
      subject: 'Gratulujeme – splnili ste požiadavky kurzu',
      body: '<p>Dobrý deň, {{student_name}},</p><p>Gratulujeme! Splnili ste podmienky na dokončenie kurzu <strong>{{course_name}}</strong>.</p>{{course_message}}<p>S pozdravom,<br>{{org_name}}</p>',
      cta: 'Zobraziť certifikát'
    },
    studentOrgInvite: {
      subject: 'Boli ste pozvaný ako študent',
      body: '<p>Dobrý deň,</p><p>Boli ste pozvaný, aby ste sa ako študent pripojili k organizácii <strong>{{org_name}}</strong>.</p>{{course_names}}<p>Platnosť tejto pozvánky vyprší <strong>{{expires_at}}</strong>.</p>',
      cta: 'Prijať pozvánku'
    },
    studentCohortWelcome: {
      subject: 'Máte prístup ku kohorte',
      body: '<p>Dobrý deň,</p><p>Teraz máte prístup ku kohorte <strong>{{cohort_name}}</strong> v organizácii <strong>{{org_name}}</strong>.</p><p>Ak narazíte na akýkoľvek problém, obráťte sa na svojho lektora.</p><p>S pozdravom,<br>{{org_name}}</p>',
      cta: 'Otvoriť kohortu'
    },
    studentProvePayment: {
      subject: 'Zostáva už len jeden krok',
      body: '<p>Dobrý deň, {{student_name}},</p><p>Ste o krok bližšie k tomu, aby ste sa pripojili ku kurzu <strong>{{course_name}}</strong>.</p><p>Pošlite doklad o platbe na adresu <strong>{{teacher_email}}</strong> a pripojte sa ku kurzu.</p><p>Čoskoro sa uvidíme na hodine.</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} – {{due_status}}',
      body: '<p>Dobrý deň,</p><p>Cieľ <strong>{{goal_title}}</strong> v kohorte <strong>{{cohort_name}}</strong> v organizácii {{org_name}} vyžaduje vašu pozornosť.</p><p>{{due_status}}</p><p>Váš pokrok: <strong>dokončené kurzy: {{completed_count}} z {{required_count}}</strong>.</p><p>S pozdravom,<br>{{org_name}}</p>',
      cta: 'Otvoriť LMS'
    },
    quizAssigned: {
      subject: 'Máte kvíz na vyriešenie',
      body: '<p>Dobrý deň,</p><p>V kurze <strong>{{course_name}}</strong> v organizácii <strong>{{org_name}}</strong> vám bol pridelený kvíz <strong>{{exercise_title}}</strong>.</p><p>S pozdravom,<br>{{org_name}}</p>',
      cta: 'Vyriešiť kvíz'
    },
    sessionReminder: {
      subject: 'Pripomienka: blíži sa vaša živá lekcia',
      body: '<p>Dobrý deň,</p><p>Vaša živá lekcia <strong>{{session_title}}</strong> v kurze <strong>{{course_name}}</strong> sa začína <strong>{{when}}</strong>.</p><p><strong>Kedy:</strong> {{session_time}}</p><p>Uvidíme sa,<br>{{org_name}}</p>',
      cta: 'Pripojiť sa k lekcii'
    },
    sessionUpdated: {
      subject: 'Aktualizácia: údaje o vašej živej lekcii sa zmenili',
      body: '<p>Dobrý deň,</p><p>Živá lekcia <strong>{{session_title}}</strong> v kurze <strong>{{course_name}}</strong> bola aktualizovaná.</p><p><strong>Nový čas:</strong> {{session_time}}</p><p>Priložená pozvánka do kalendára aktualizuje udalosť vo vašom kalendári.</p><p>S pozdravom,<br>{{org_name}}</p>',
      cta: 'Pripojiť sa k lekcii'
    },
    submissionGraded: {
      subject: 'Vaše odovzdanie cvičenia bolo aktualizované',
      body: '<p>Dobrý deň, {{student_name}},</p><p>Stav vášho odovzdania cvičenia <strong>{{exercise_title}}</strong> v kurze <strong>{{course_name}}</strong> je teraz <strong>{{status}}</strong>.</p><p><strong>Vaše skóre:</strong> {{score}}</p><p>Toto cvičenie je súčasťou lekcie <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Otvoriť cvičenie',
      ctaWhenScored: 'Zobraziť výsledok'
    },
    newsfeedPost: {
      subject: 'Nový príspevok v kurze',
      body: '<p><strong>{{teacher_name}}</strong> pridal(a) príspevok v kurze, ktorý absolvujete: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Zobraziť príspevok'
    }
  }
};

const th: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'สงวนลิขสิทธิ์',
    website: 'เว็บไซต์',
    terms: 'ข้อกำหนด',
    privacy: 'ความเป็นส่วนตัว',
    poweredBy: 'ขับเคลื่อนโดย ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'คุณได้รับเชิญให้เข้าร่วมคอร์ส',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>คุณได้รับเชิญให้เข้าร่วมคอร์ส <strong>{{course_name}}</strong> ใน {{org_name}}</p><p>คำเชิญนี้จะหมดอายุเมื่อ <strong>{{expires_at}}</strong></p>',
      cta: 'เข้าร่วมคอร์ส'
    },
    studentCourseWelcome: {
      subject: 'คุณเข้าถึงคอร์ส {{course_name}} ได้แล้ว',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>ตอนนี้คุณเข้าถึงคอร์ส <strong>{{course_name}}</strong> ใน <strong>{{org_name}}</strong> ได้แล้ว</p><p>หากพบปัญหาใด ๆ โปรดติดต่อผู้สอนของคุณ</p><p>ขอแสดงความนับถือ<br>{{org_name}}</p>',
      cta: 'เปิดคอร์ส'
    },
    studentCourseCompletion: {
      subject: 'ขอแสดงความยินดี — คุณผ่านเกณฑ์การเรียนจบคอร์สแล้ว',
      body: '<p>สวัสดีคุณ {{student_name}}</p><p>ขอแสดงความยินดี! คุณผ่านเกณฑ์การเรียนจบคอร์ส <strong>{{course_name}}</strong> แล้ว</p>{{course_message}}<p>ขอแสดงความนับถือ<br>{{org_name}}</p>',
      cta: 'ดูใบรับรอง'
    },
    studentOrgInvite: {
      subject: 'คุณได้รับเชิญให้เข้าร่วมในฐานะผู้เรียน',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>คุณได้รับเชิญให้เข้าร่วม <strong>{{org_name}}</strong> ในฐานะผู้เรียน</p>{{course_names}}<p>คำเชิญนี้จะหมดอายุเมื่อ <strong>{{expires_at}}</strong></p>',
      cta: 'ตอบรับคำเชิญ'
    },
    studentCohortWelcome: {
      subject: 'คุณเข้าถึงกลุ่มเรียนได้แล้ว',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>ตอนนี้คุณเข้าถึงกลุ่มเรียน <strong>{{cohort_name}}</strong> ใน <strong>{{org_name}}</strong> ได้แล้ว</p><p>หากพบปัญหาใด ๆ โปรดติดต่อผู้สอนของคุณ</p><p>ขอแสดงความนับถือ<br>{{org_name}}</p>',
      cta: 'เปิดกลุ่มเรียน'
    },
    studentProvePayment: {
      subject: 'เหลืออีกเพียงขั้นตอนเดียว',
      body: '<p>สวัสดีคุณ {{student_name}}</p><p>อีกเพียงขั้นตอนเดียวคุณก็จะได้เข้าร่วมคอร์ส <strong>{{course_name}}</strong></p><p>โปรดส่งหลักฐานการชำระเงินไปที่ <strong>{{teacher_email}}</strong> เพื่อเข้าร่วมคอร์ส</p><p>แล้วพบกันในห้องเรียนนะคะ/ครับ</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>เป้าหมาย <strong>{{goal_title}}</strong> ใน <strong>{{cohort_name}}</strong> ที่ {{org_name}} ต้องการความสนใจจากคุณ</p><p>{{due_status}}</p><p>ความคืบหน้าของคุณ: <strong>เรียนจบแล้ว {{completed_count}} จาก {{required_count}} คอร์ส</strong></p><p>ขอแสดงความนับถือ<br>{{org_name}}</p>',
      cta: 'เปิด LMS'
    },
    quizAssigned: {
      subject: 'คุณมีแบบทดสอบที่ต้องทำ',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>แบบทดสอบ <strong>{{exercise_title}}</strong> ถูกมอบหมายให้คุณในคอร์ส <strong>{{course_name}}</strong> ที่ <strong>{{org_name}}</strong></p><p>ขอแสดงความนับถือ<br>{{org_name}}</p>',
      cta: 'ทำแบบทดสอบ'
    },
    sessionReminder: {
      subject: 'การแจ้งเตือน: ใกล้ถึงเวลาเรียนสดของคุณแล้ว',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>เซสชันสด <strong>{{session_title}}</strong> ในคอร์ส <strong>{{course_name}}</strong> จะเริ่ม<strong>{{when}}</strong></p><p><strong>เวลา:</strong> {{session_time}}</p><p>แล้วพบกันนะคะ/ครับ<br>{{org_name}}</p>',
      cta: 'เข้าร่วมเซสชัน'
    },
    sessionUpdated: {
      subject: 'อัปเดต: รายละเอียดเซสชันสดของคุณมีการเปลี่ยนแปลง',
      body: '<p>สวัสดีค่ะ/ครับ</p><p>เซสชันสด <strong>{{session_title}}</strong> ในคอร์ส <strong>{{course_name}}</strong> มีการอัปเดต</p><p><strong>เวลาใหม่:</strong> {{session_time}}</p><p>คำเชิญในปฏิทินที่แนบมาจะอัปเดตกิจกรรมในปฏิทินของคุณ</p><p>ขอแสดงความนับถือ<br>{{org_name}}</p>',
      cta: 'เข้าร่วมเซสชัน'
    },
    submissionGraded: {
      subject: 'งานที่คุณส่งมีการอัปเดต',
      body: '<p>สวัสดีคุณ {{student_name}}</p><p>สถานะงานที่คุณส่งสำหรับแบบฝึกหัด <strong>{{exercise_title}}</strong> ในคอร์ส <strong>{{course_name}}</strong> ตอนนี้คือ <strong>{{status}}</strong></p><p><strong>คะแนนของคุณ:</strong> {{score}}</p><p>แบบฝึกหัดนี้เป็นส่วนหนึ่งของบทเรียน <strong>{{lesson_title}}</strong></p>',
      cta: 'เปิดแบบฝึกหัด',
      ctaWhenScored: 'ดูผลของคุณ'
    },
    newsfeedPost: {
      subject: 'มีโพสต์ใหม่ในคอร์ส',
      body: '<p><strong>{{teacher_name}}</strong> โพสต์ในคอร์สที่คุณกำลังเรียนอยู่: <strong>{{course_name}}</strong></p>{{post_content}}',
      cta: 'ดูโพสต์'
    }
  }
};

const uk: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: 'Усі права захищено.',
    website: 'Вебсайт',
    terms: 'Умови',
    privacy: 'Конфіденційність',
    poweredBy: 'Працює на ClassroomIO'
  },
  templates: {
    studentCourseInvite: {
      subject: 'Вас запрошено приєднатися до курсу',
      body: '<p>Вітаємо,</p><p>Вас запрошено приєднатися до курсу <strong>{{course_name}}</strong> в {{org_name}}.</p><p>Запрошення дійсне до <strong>{{expires_at}}</strong>.</p>',
      cta: 'Приєднатися до курсу'
    },
    studentCourseWelcome: {
      subject: 'Ви маєте доступ до курсу {{course_name}}',
      body: '<p>Вітаємо,</p><p>Тепер ви маєте доступ до курсу <strong>{{course_name}}</strong> в <strong>{{org_name}}</strong>.</p><p>Якщо виникнуть труднощі, зверніться до свого викладача.</p><p>З найкращими побажаннями,<br>{{org_name}}</p>',
      cta: 'Відкрити курс'
    },
    studentCourseCompletion: {
      subject: 'Вітаємо — ви виконали вимоги курсу',
      body: '<p>Вітаємо, {{student_name}},</p><p>Вітаємо! Ви виконали вимоги для завершення курсу <strong>{{course_name}}</strong>.</p>{{course_message}}<p>З найкращими побажаннями,<br>{{org_name}}</p>',
      cta: 'Переглянути сертифікат'
    },
    studentOrgInvite: {
      subject: 'Вас запрошено приєднатися як студента',
      body: '<p>Вітаємо,</p><p>Вас запрошено приєднатися до <strong>{{org_name}}</strong> як студента.</p>{{course_names}}<p>Запрошення дійсне до <strong>{{expires_at}}</strong>.</p>',
      cta: 'Прийняти запрошення'
    },
    studentCohortWelcome: {
      subject: 'Ви маєте доступ до когорти',
      body: '<p>Вітаємо,</p><p>Тепер ви маєте доступ до когорти <strong>{{cohort_name}}</strong> в <strong>{{org_name}}</strong>.</p><p>Якщо виникнуть труднощі, зверніться до свого викладача.</p><p>З найкращими побажаннями,<br>{{org_name}}</p>',
      cta: 'Відкрити когорту'
    },
    studentProvePayment: {
      subject: 'Залишився ще один крок',
      body: '<p>Вітаємо, {{student_name}},</p><p>Ви на крок ближче до курсу <strong>{{course_name}}</strong>.</p><p>Щоб приєднатися до курсу, надішліть підтвердження оплати на адресу <strong>{{teacher_email}}</strong>.</p><p>До зустрічі на заняттях!</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>Вітаємо,</p><p>Ціль <strong>{{goal_title}}</strong> у когорті <strong>{{cohort_name}}</strong> в {{org_name}} потребує вашої уваги.</p><p>{{due_status}}</p><p>Ваш прогрес: <strong>завершено курсів: {{completed_count}} з {{required_count}}</strong>.</p><p>З найкращими побажаннями,<br>{{org_name}}</p>',
      cta: 'Відкрити платформу'
    },
    quizAssigned: {
      subject: 'Вам призначено тест',
      body: '<p>Вітаємо,</p><p>Вам призначено тест <strong>{{exercise_title}}</strong> у курсі <strong>{{course_name}}</strong> в <strong>{{org_name}}</strong>.</p><p>З найкращими побажаннями,<br>{{org_name}}</p>',
      cta: 'Пройти тест'
    },
    sessionReminder: {
      subject: 'Нагадування: незабаром ваше онлайн-заняття',
      body: '<p>Вітаємо,</p><p>Ваше онлайн-заняття <strong>{{session_title}}</strong> у курсі <strong>{{course_name}}</strong> розпочнеться <strong>{{when}}</strong>.</p><p><strong>Коли:</strong> {{session_time}}</p><p>До зустрічі,<br>{{org_name}}</p>',
      cta: 'Приєднатися до заняття'
    },
    sessionUpdated: {
      subject: 'Оновлення: деталі вашого онлайн-заняття змінилися',
      body: '<p>Вітаємо,</p><p>Онлайн-заняття <strong>{{session_title}}</strong> у курсі <strong>{{course_name}}</strong> було оновлено.</p><p><strong>Новий час:</strong> {{session_time}}</p><p>Додане запрошення до календаря оновить подію у вашому календарі.</p><p>З найкращими побажаннями,<br>{{org_name}}</p>',
      cta: 'Приєднатися до заняття'
    },
    submissionGraded: {
      subject: 'Вашу роботу до вправи оновлено',
      body: '<p>Вітаємо, {{student_name}},</p><p>Статус вашої роботи до вправи <strong>{{exercise_title}}</strong> у курсі <strong>{{course_name}}</strong> тепер: <strong>{{status}}</strong>.</p><p><strong>Ваш результат:</strong> {{score}}</p><p>Ця вправа є частиною уроку <strong>{{lesson_title}}</strong>.</p>',
      cta: 'Відкрити вправу',
      ctaWhenScored: 'Переглянути результат'
    },
    newsfeedPost: {
      subject: 'Нова публікація в курсі',
      body: '<p><strong>{{teacher_name}}</strong> опублікував(-ла) допис у курсі, який ви проходите: <strong>{{course_name}}</strong>.</p>{{post_content}}',
      cta: 'Переглянути допис'
    }
  }
};

const zh: StudentEmailLocaleCopy = {
  footer: {
    rightsReserved: '保留所有权利。',
    website: '网站',
    terms: '服务条款',
    privacy: '隐私政策',
    poweredBy: '由 ClassroomIO 提供支持'
  },
  templates: {
    studentCourseInvite: {
      subject: '您已被邀请加入课程',
      body: '<p>您好，</p><p>您已被邀请加入 {{org_name}} 的课程 <strong>{{course_name}}</strong>。</p><p>此邀请将于 <strong>{{expires_at}}</strong> 过期。</p>',
      cta: '加入课程'
    },
    studentCourseWelcome: {
      subject: '您已获得 {{course_name}} 的访问权限',
      body: '<p>您好，</p><p>您现在可以访问 <strong>{{org_name}}</strong> 中的课程 <strong>{{course_name}}</strong>。</p><p>如遇到任何问题，请联系您的讲师。</p><p>祝学习愉快，<br>{{org_name}}</p>',
      cta: '打开课程'
    },
    studentCourseCompletion: {
      subject: '恭喜您——已完成课程要求',
      body: '<p>{{student_name}}，您好，</p><p>恭喜您！您已达到 <strong>{{course_name}}</strong> 的结课要求。</p>{{course_message}}<p>祝好，<br>{{org_name}}</p>',
      cta: '查看证书'
    },
    studentOrgInvite: {
      subject: '您已被邀请以学员身份加入',
      body: '<p>您好，</p><p>您已被邀请以学员身份加入 <strong>{{org_name}}</strong>。</p>{{course_names}}<p>此邀请将于 <strong>{{expires_at}}</strong> 过期。</p>',
      cta: '接受邀请'
    },
    studentCohortWelcome: {
      subject: '您已获得班级的访问权限',
      body: '<p>您好，</p><p>您现在可以访问 <strong>{{org_name}}</strong> 中的班级 <strong>{{cohort_name}}</strong>。</p><p>如遇到任何问题，请联系您的讲师。</p><p>祝学习愉快，<br>{{org_name}}</p>',
      cta: '打开班级'
    },
    studentProvePayment: {
      subject: '还差最后一步',
      body: '<p>{{student_name}}，您好，</p><p>您离加入 <strong>{{course_name}}</strong> 只差一步了。</p><p>请将您的付款凭证发送至 <strong>{{teacher_email}}</strong>，即可加入课程。</p><p>期待与您在课堂上见面。</p><p>{{org_name}}</p>'
    },
    cohortGoalReminder: {
      subject: '{{goal_title}} — {{due_status}}',
      body: '<p>您好，</p><p>{{org_name}} <strong>{{cohort_name}}</strong> 中的目标 <strong>{{goal_title}}</strong> 需要您的关注。</p><p>{{due_status}}</p><p>您的进度：<strong>已完成 {{completed_count}} 门课程，共 {{required_count}} 门</strong>。</p><p>祝好，<br>{{org_name}}</p>',
      cta: '打开学习平台'
    },
    quizAssigned: {
      subject: '您有一项测验待完成',
      body: '<p>您好，</p><p><strong>{{org_name}}</strong> 的课程 <strong>{{course_name}}</strong> 中已为您布置测验 <strong>{{exercise_title}}</strong>。</p><p>祝好，<br>{{org_name}}</p>',
      cta: '开始测验'
    },
    sessionReminder: {
      subject: '提醒：您的直播课即将开始',
      body: '<p>您好，</p><p>您在 <strong>{{course_name}}</strong> 中的直播课 <strong>{{session_title}}</strong> 将于 <strong>{{when}}</strong> 开始。</p><p><strong>时间：</strong>{{session_time}}</p><p>到时见，<br>{{org_name}}</p>',
      cta: '加入直播课'
    },
    sessionUpdated: {
      subject: '已更新：您的直播课详情有变动',
      body: '<p>您好，</p><p><strong>{{course_name}}</strong> 中的直播课 <strong>{{session_title}}</strong> 已更新。</p><p><strong>新时间：</strong>{{session_time}}</p><p>随附的日历邀请将更新您日历中的日程。</p><p>祝好，<br>{{org_name}}</p>',
      cta: '加入直播课'
    },
    submissionGraded: {
      subject: '您的练习提交状态已更新',
      body: '<p>{{student_name}}，您好，</p><p>您在 <strong>{{course_name}}</strong> 中提交的练习 <strong>{{exercise_title}}</strong> 的状态现为 <strong>{{status}}</strong>。</p><p><strong>您的得分：</strong>{{score}}</p><p>该练习属于课时 <strong>{{lesson_title}}</strong>。</p>',
      cta: '打开练习',
      ctaWhenScored: '查看成绩'
    },
    newsfeedPost: {
      subject: '课程有新动态',
      body: '<p><strong>{{teacher_name}}</strong> 在您正在学习的课程 <strong>{{course_name}}</strong> 中发布了新动态。</p>{{post_content}}',
      cta: '查看动态'
    }
  }
};

export const STUDENT_EMAIL_CATALOG: Record<EmailLocale, StudentEmailLocaleCopy> = {
  en,
  hi,
  fr,
  pt,
  de,
  vi,
  ru,
  es,
  pl,
  da,
  tr,
  it,
  ja,
  ar,
  bn,
  fa,
  id,
  ko,
  nl,
  sk,
  th,
  uk,
  zh
};
