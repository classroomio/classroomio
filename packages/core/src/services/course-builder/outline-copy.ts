/** The words of an outline course in one course language. `{product}` is replaced with the product's name. */
export interface OutlineCopy {
  marker: string;
  courseTitle: string;
  sections: Array<{ title: string; lessons: Array<{ title: string; prompt: string }> }>;
}

export const OUTLINE_COPY: Record<string, OutlineCopy> = {
  en: {
    marker: 'Draft outline: add your content',
    courseTitle: 'Getting started with {product}',
    sections: [
      {
        title: 'Getting to know {product}',
        lessons: [
          {
            title: 'What {product} is',
            prompt: 'Explain in your own words what {product} does and the problem it solves.'
          },
          {
            title: 'Who {product} is for',
            prompt: 'Describe who uses {product} and what they want to achieve with it.'
          }
        ]
      },
      {
        title: 'Your first steps with {product}',
        lessons: [
          {
            title: 'Setting up {product}',
            prompt: 'List what a new person needs before they start, and how they begin.'
          },
          {
            title: 'Your first task in {product}',
            prompt: 'Walk through the first thing a new person should do, step by step.'
          }
        ]
      },
      {
        title: 'Getting help with {product}',
        lessons: [
          { title: 'Common questions about {product}', prompt: 'Answer the questions new people ask most often.' },
          {
            title: 'Where to go next',
            prompt: 'Point learners to the next course, your support team, or your documentation.'
          }
        ]
      }
    ]
  },
  fr: {
    marker: 'Plan provisoire : ajoutez votre contenu',
    courseTitle: 'Bien démarrer avec {product}',
    sections: [
      {
        title: 'Découvrir {product}',
        lessons: [
          {
            title: 'Ce qu’est {product}',
            prompt: 'Expliquez avec vos propres mots ce que fait {product} et le problème qu’il résout.'
          },
          {
            title: 'À qui s’adresse {product}',
            prompt: 'Décrivez qui utilise {product} et ce que ces personnes veulent accomplir.'
          }
        ]
      },
      {
        title: 'Vos premiers pas avec {product}',
        lessons: [
          {
            title: 'Configurer {product}',
            prompt: 'Listez ce dont une nouvelle personne a besoin avant de commencer, et comment elle démarre.'
          },
          {
            title: 'Votre première tâche dans {product}',
            prompt: 'Décrivez étape par étape la première chose qu’une nouvelle personne doit faire.'
          }
        ]
      },
      {
        title: 'Obtenir de l’aide sur {product}',
        lessons: [
          {
            title: 'Questions fréquentes sur {product}',
            prompt: 'Répondez aux questions que les nouveaux venus posent le plus souvent.'
          },
          {
            title: 'Pour aller plus loin',
            prompt: 'Orientez les apprenants vers le cours suivant, votre équipe support ou votre documentation.'
          }
        ]
      }
    ]
  },
  de: {
    marker: 'Entwurf einer Gliederung: Fügen Sie Ihre Inhalte hinzu',
    courseTitle: 'Erste Schritte mit {product}',
    sections: [
      {
        title: '{product} kennenlernen',
        lessons: [
          {
            title: 'Was {product} ist',
            prompt: 'Erklären Sie in eigenen Worten, was {product} tut und welches Problem es löst.'
          },
          {
            title: 'Für wen {product} gedacht ist',
            prompt: 'Beschreiben Sie, wer {product} nutzt und was diese Menschen damit erreichen wollen.'
          }
        ]
      },
      {
        title: 'Ihre ersten Schritte mit {product}',
        lessons: [
          {
            title: '{product} einrichten',
            prompt: 'Listen Sie auf, was eine neue Person vor dem Start braucht und wie sie beginnt.'
          },
          {
            title: 'Ihre erste Aufgabe in {product}',
            prompt: 'Beschreiben Sie Schritt für Schritt, was eine neue Person als Erstes tun sollte.'
          }
        ]
      },
      {
        title: 'Hilfe zu {product}',
        lessons: [
          {
            title: 'Häufige Fragen zu {product}',
            prompt: 'Beantworten Sie die Fragen, die neue Nutzer am häufigsten stellen.'
          },
          {
            title: 'Wie es weitergeht',
            prompt: 'Verweisen Sie auf den nächsten Kurs, Ihr Support-Team oder Ihre Dokumentation.'
          }
        ]
      }
    ]
  },
  es: {
    marker: 'Esquema provisional: añade tu contenido',
    courseTitle: 'Primeros pasos con {product}',
    sections: [
      {
        title: 'Conoce {product}',
        lessons: [
          {
            title: 'Qué es {product}',
            prompt: 'Explica con tus propias palabras qué hace {product} y qué problema resuelve.'
          },
          {
            title: 'Para quién es {product}',
            prompt: 'Describe quién usa {product} y qué quiere conseguir con él.'
          }
        ]
      },
      {
        title: 'Tus primeros pasos con {product}',
        lessons: [
          {
            title: 'Configurar {product}',
            prompt: 'Enumera lo que necesita una persona nueva antes de empezar y cómo comienza.'
          },
          {
            title: 'Tu primera tarea en {product}',
            prompt: 'Explica paso a paso lo primero que debe hacer una persona nueva.'
          }
        ]
      },
      {
        title: 'Obtener ayuda con {product}',
        lessons: [
          {
            title: 'Preguntas frecuentes sobre {product}',
            prompt: 'Responde a las preguntas que más hacen las personas nuevas.'
          },
          {
            title: 'Próximos pasos',
            prompt: 'Indica a los alumnos el siguiente curso, tu equipo de soporte o tu documentación.'
          }
        ]
      }
    ]
  },
  pt: {
    marker: 'Esboço provisório: adicione o seu conteúdo',
    courseTitle: 'Primeiros passos com {product}',
    sections: [
      {
        title: 'Conhecer {product}',
        lessons: [
          {
            title: 'O que é {product}',
            prompt: 'Explique com as suas palavras o que {product} faz e que problema resolve.'
          },
          {
            title: 'Para quem é {product}',
            prompt: 'Descreva quem usa {product} e o que pretende alcançar com ele.'
          }
        ]
      },
      {
        title: 'Os seus primeiros passos com {product}',
        lessons: [
          {
            title: 'Configurar {product}',
            prompt: 'Liste o que uma pessoa nova precisa antes de começar e como começa.'
          },
          {
            title: 'A sua primeira tarefa em {product}',
            prompt: 'Descreva passo a passo a primeira coisa que uma pessoa nova deve fazer.'
          }
        ]
      },
      {
        title: 'Obter ajuda com {product}',
        lessons: [
          {
            title: 'Perguntas frequentes sobre {product}',
            prompt: 'Responda às perguntas que as pessoas novas fazem com mais frequência.'
          },
          {
            title: 'Próximos passos',
            prompt: 'Indique aos formandos o próximo curso, a sua equipa de suporte ou a sua documentação.'
          }
        ]
      }
    ]
  },
  it: {
    marker: 'Bozza di struttura: aggiungi i tuoi contenuti',
    courseTitle: 'Primi passi con {product}',
    sections: [
      {
        title: 'Conoscere {product}',
        lessons: [
          {
            title: 'Che cos’è {product}',
            prompt: 'Spiega con parole tue che cosa fa {product} e quale problema risolve.'
          },
          {
            title: 'A chi si rivolge {product}',
            prompt: 'Descrivi chi usa {product} e che cosa vuole ottenere.'
          }
        ]
      },
      {
        title: 'I primi passi con {product}',
        lessons: [
          {
            title: 'Configurare {product}',
            prompt: 'Elenca ciò che serve a una persona nuova prima di iniziare e come comincia.'
          },
          {
            title: 'La prima attività in {product}',
            prompt: 'Descrivi passo dopo passo la prima cosa che una persona nuova dovrebbe fare.'
          }
        ]
      },
      {
        title: 'Ottenere aiuto su {product}',
        lessons: [
          {
            title: 'Domande frequenti su {product}',
            prompt: 'Rispondi alle domande che le persone nuove fanno più spesso.'
          },
          {
            title: 'Come proseguire',
            prompt: 'Indica il corso successivo, il tuo team di supporto o la tua documentazione.'
          }
        ]
      }
    ]
  },
  pl: {
    marker: 'Wstępny konspekt: dodaj swoje treści',
    courseTitle: 'Pierwsze kroki z {product}',
    sections: [
      {
        title: 'Poznaj {product}',
        lessons: [
          {
            title: 'Czym jest {product}',
            prompt: 'Wyjaśnij własnymi słowami, co robi {product} i jaki problem rozwiązuje.'
          },
          {
            title: 'Dla kogo jest {product}',
            prompt: 'Opisz, kto korzysta z {product} i co chce dzięki temu osiągnąć.'
          }
        ]
      },
      {
        title: 'Pierwsze kroki w {product}',
        lessons: [
          {
            title: 'Konfiguracja {product}',
            prompt: 'Wypisz, czego nowa osoba potrzebuje przed rozpoczęciem i jak zaczyna.'
          },
          {
            title: 'Pierwsze zadanie w {product}',
            prompt: 'Opisz krok po kroku pierwszą rzecz, którą powinna zrobić nowa osoba.'
          }
        ]
      },
      {
        title: 'Pomoc dotycząca {product}',
        lessons: [
          {
            title: 'Częste pytania o {product}',
            prompt: 'Odpowiedz na pytania, które nowe osoby zadają najczęściej.'
          },
          {
            title: 'Co dalej',
            prompt: 'Wskaż kursantom kolejny kurs, zespół wsparcia lub dokumentację.'
          }
        ]
      }
    ]
  },
  da: {
    marker: 'Udkast til disposition: tilføj dit indhold',
    courseTitle: 'Kom godt i gang med {product}',
    sections: [
      {
        title: 'Lær {product} at kende',
        lessons: [
          {
            title: 'Hvad {product} er',
            prompt: 'Forklar med dine egne ord, hvad {product} gør, og hvilket problem det løser.'
          },
          {
            title: 'Hvem {product} er til',
            prompt: 'Beskriv, hvem der bruger {product}, og hvad de vil opnå med det.'
          }
        ]
      },
      {
        title: 'Dine første skridt med {product}',
        lessons: [
          {
            title: 'Opsætning af {product}',
            prompt: 'Skriv, hvad en ny person har brug for, før de går i gang, og hvordan de begynder.'
          },
          {
            title: 'Din første opgave i {product}',
            prompt: 'Gennemgå trin for trin det første, en ny person bør gøre.'
          }
        ]
      },
      {
        title: 'Få hjælp til {product}',
        lessons: [
          {
            title: 'Almindelige spørgsmål om {product}',
            prompt: 'Besvar de spørgsmål, nye personer oftest stiller.'
          },
          {
            title: 'Næste skridt',
            prompt: 'Henvis deltagerne til næste kursus, jeres supportteam eller jeres dokumentation.'
          }
        ]
      }
    ]
  },
  tr: {
    marker: 'Taslak ana hat: içeriğinizi ekleyin',
    courseTitle: '{product} ile başlarken',
    sections: [
      {
        title: '{product} hakkında bilgi edinin',
        lessons: [
          {
            title: '{product} nedir',
            prompt: '{product} ürününün ne yaptığını ve hangi sorunu çözdüğünü kendi sözlerinizle açıklayın.'
          },
          {
            title: '{product} kimler için',
            prompt: '{product} ürününü kimlerin kullandığını ve onunla neyi başarmak istediklerini anlatın.'
          }
        ]
      },
      {
        title: '{product} ile ilk adımlarınız',
        lessons: [
          {
            title: '{product} kurulumu',
            prompt: 'Yeni bir kişinin başlamadan önce nelere ihtiyaç duyduğunu ve nasıl başladığını listeleyin.'
          },
          {
            title: '{product} içindeki ilk göreviniz',
            prompt: 'Yeni bir kişinin yapması gereken ilk şeyi adım adım anlatın.'
          }
        ]
      },
      {
        title: '{product} için yardım alma',
        lessons: [
          {
            title: '{product} hakkında sık sorulan sorular',
            prompt: 'Yeni kişilerin en sık sorduğu soruları yanıtlayın.'
          },
          {
            title: 'Sonraki adımlar',
            prompt: 'Öğrencileri bir sonraki kursa, destek ekibinize veya dokümantasyonunuza yönlendirin.'
          }
        ]
      }
    ]
  },
  ru: {
    marker: 'Черновой план: добавьте свой контент',
    courseTitle: 'Начало работы с {product}',
    sections: [
      {
        title: 'Знакомство с {product}',
        lessons: [
          {
            title: 'Что такое {product}',
            prompt: 'Объясните своими словами, что делает {product} и какую проблему решает.'
          },
          {
            title: 'Для кого {product}',
            prompt: 'Опишите, кто пользуется {product} и чего эти люди хотят достичь.'
          }
        ]
      },
      {
        title: 'Первые шаги в {product}',
        lessons: [
          {
            title: 'Настройка {product}',
            prompt: 'Перечислите, что нужно новому человеку перед началом и с чего он начинает.'
          },
          {
            title: 'Первая задача в {product}',
            prompt: 'Опишите шаг за шагом, что новому человеку нужно сделать в первую очередь.'
          }
        ]
      },
      {
        title: 'Помощь по {product}',
        lessons: [
          {
            title: 'Частые вопросы о {product}',
            prompt: 'Ответьте на вопросы, которые новички задают чаще всего.'
          },
          {
            title: 'Что дальше',
            prompt: 'Направьте учащихся к следующему курсу, вашей службе поддержки или документации.'
          }
        ]
      }
    ]
  },
  vi: {
    marker: 'Dàn ý nháp: hãy thêm nội dung của bạn',
    courseTitle: 'Bắt đầu với {product}',
    sections: [
      {
        title: 'Làm quen với {product}',
        lessons: [
          {
            title: '{product} là gì',
            prompt: 'Giải thích bằng lời của bạn {product} làm gì và giải quyết vấn đề nào.'
          },
          {
            title: '{product} dành cho ai',
            prompt: 'Mô tả ai sử dụng {product} và họ muốn đạt được điều gì.'
          }
        ]
      },
      {
        title: 'Những bước đầu tiên với {product}',
        lessons: [
          {
            title: 'Thiết lập {product}',
            prompt: 'Liệt kê những gì người mới cần trước khi bắt đầu và cách họ bắt đầu.'
          },
          {
            title: 'Nhiệm vụ đầu tiên trong {product}',
            prompt: 'Hướng dẫn từng bước việc đầu tiên người mới nên làm.'
          }
        ]
      },
      {
        title: 'Nhận trợ giúp về {product}',
        lessons: [
          {
            title: 'Câu hỏi thường gặp về {product}',
            prompt: 'Trả lời những câu hỏi người mới thường hỏi nhất.'
          },
          {
            title: 'Bước tiếp theo',
            prompt: 'Chỉ cho học viên khóa học tiếp theo, đội hỗ trợ hoặc tài liệu của bạn.'
          }
        ]
      }
    ]
  },
  hi: {
    marker: 'प्रारूप रूपरेखा: अपनी सामग्री जोड़ें',
    courseTitle: '{product} के साथ शुरुआत',
    sections: [
      {
        title: '{product} को जानें',
        lessons: [
          {
            title: '{product} क्या है',
            prompt: 'अपने शब्दों में बताएँ कि {product} क्या करता है और कौन-सी समस्या हल करता है।'
          },
          {
            title: '{product} किसके लिए है',
            prompt: 'बताएँ कि {product} का उपयोग कौन करता है और वे इससे क्या हासिल करना चाहते हैं।'
          }
        ]
      },
      {
        title: '{product} के साथ आपके पहले कदम',
        lessons: [
          {
            title: '{product} सेट अप करना',
            prompt: 'लिखें कि किसी नए व्यक्ति को शुरू करने से पहले क्या चाहिए और वे कैसे शुरू करते हैं।'
          },
          {
            title: '{product} में आपका पहला काम',
            prompt: 'चरण-दर-चरण बताएँ कि किसी नए व्यक्ति को सबसे पहले क्या करना चाहिए।'
          }
        ]
      },
      {
        title: '{product} के लिए सहायता',
        lessons: [
          {
            title: '{product} के बारे में आम सवाल',
            prompt: 'नए लोगों द्वारा सबसे अधिक पूछे जाने वाले सवालों के जवाब दें।'
          },
          {
            title: 'आगे क्या करें',
            prompt: 'शिक्षार्थियों को अगले कोर्स, अपनी सहायता टीम या अपने दस्तावेज़ों की ओर ले जाएँ।'
          }
        ]
      }
    ]
  },
  ja: {
    marker: '下書きの構成：内容を追加してください',
    courseTitle: '{product} を始めよう',
    sections: [
      {
        title: '{product} を知る',
        lessons: [
          {
            title: '{product} とは',
            prompt: '{product} が何をするのか、どんな課題を解決するのかを自分の言葉で説明してください。'
          },
          {
            title: '{product} の対象ユーザー',
            prompt: '{product} を使うのはどんな人で、何を達成したいのかを説明してください。'
          }
        ]
      },
      {
        title: '{product} の最初のステップ',
        lessons: [
          {
            title: '{product} のセットアップ',
            prompt: '始める前に新しい人が必要なものと、始め方を書き出してください。'
          },
          {
            title: '{product} での最初のタスク',
            prompt: '新しい人が最初に行うべきことを、手順を追って説明してください。'
          }
        ]
      },
      {
        title: '{product} のヘルプ',
        lessons: [
          {
            title: '{product} についてよくある質問',
            prompt: '新しい人から最もよく寄せられる質問に答えてください。'
          },
          {
            title: '次のステップ',
            prompt: '学習者を次のコース、サポートチーム、またはドキュメントへ案内してください。'
          }
        ]
      }
    ]
  }
};
