export const selectors = {
  shellReady: [
    '[role="main"]',
    '#topSearchInput',
    '[aria-label*="Recherchez des e-mails"]',
    '[aria-label*="Message list"]',
    '[aria-label*="Lista de mensagens"]',
    '[data-app-section="Mail"]'
  ],
  sentItemsNav: [
    '[role="treeitem"][data-folder-name="éléments envoyés"]',
    '[role="treeitem"][title^="Éléments envoyés"]',
    '[role="treeitem"]:has-text("Éléments envoyés")',
    'nav [role="treeitem"][aria-label*="Sent Items"]',
    'nav [role="treeitem"][aria-label*="Itens Enviados"]',
    '[role="button"][name="Sent Items"]',
    '[title="Sent Items"]',
    'text=/^Sent Items$/i',
    'text=/^Itens Enviados$/i',
    'text=/^Éléments envoyés$/i'
  ],
  messageRows: [
    '[role="option"][data-convid]',
    '[role="option"]',
    '[aria-label*="Message list"] [role="option"]',
    '[data-automationid="messageItem"]'
  ],
  readingPane: [
    '#ConversationReadingPaneContainer',
    '#focused[aria-label="Courrier électronique"]',
    '[data-app-section="ConversationContainer"]',
    '[aria-label*="Volet de lecture"]',
    '[role="main"] [aria-label*="Reading pane"]',
    '[role="main"] [aria-label*="Painel de leitura"]',
    '[data-app-section="ReadingPane"]'
  ],
  subject: [
    '[role="heading"][aria-level="1"]',
    '[data-testid="message-subject"]',
    'h1'
  ],
  newMessageButton: [
    '[role="button"][aria-label="Nouveau message"]',
    'button:has-text("Nouveau message")',
    '[aria-label="New mail"]'
  ],
  replyButton: [
    '[role="button"][aria-label="Répondre"]',
    '[role="button"][aria-label*="Reply"]',
    '[role="button"][aria-label*="Responder"]',
    'button:has-text("Répondre")',
    'button:has-text("Reply")'
  ],
  replyAllButton: [
    '[role="button"][aria-label*="Reply all"]',
    '[role="button"][aria-label*="Responder a todos"]',
    '[role="button"][aria-label*="Répondre à tous"]',
    'button:has-text("Reply all")',
    'button:has-text("Responder a todos")',
    'button:has-text("Répondre à tous")'
  ],
  composeEditor: [
    '[role="dialog"] [role="textbox"][aria-label*="Corps du message"]',
    '[role="dialog"] [contenteditable="true"][aria-label*="Corps du message"]',
    '[role="textbox"][aria-label*="Message body"]',
    '[role="textbox"][aria-label*="Corpo da mensagem"]',
    '[role="textbox"][aria-label*="Corps du message"]',
    '[contenteditable="true"][aria-label*="Message body"]',
    '[contenteditable="true"][aria-label*="Corps du message"]',
    '[contenteditable="true"][data-lexical-editor="true"]'
  ],
  composeModal: [
    '[role="dialog"]',
    '.dMm6A',
    '.gXGox'
  ],
  composeToField: [
    '[id$="_TO"]',
    '[role="dialog"] [id$="_TO"]',
    '[role="dialog"] [aria-label="À"]',
    '[role="dialog"] [aria-label^="À"]',
    '[role="dialog"] [aria-label^="To"]',
    '[role="dialog"] input[aria-label^="À"]',
    '[role="dialog"] input[aria-label^="To"]'
  ],
  composeCcToggle: [
    '[role="dialog"] button:has-text("Cc")',
    '[role="dialog"] [role="button"]:has-text("Cc")',
    '[role="dialog"] button[aria-label*="Cc"]'
  ],
  composeCcField: [
    '[id$="_CC"]',
    '[role="dialog"] [id$="_CC"]',
    '[role="dialog"] [aria-label="Cc"]',
    '[role="dialog"] [aria-label^="Cc"]',
    '[role="dialog"] input[aria-label^="Cc"]'
  ],
  composeSubjectField: [
    'input[placeholder*="Ajouter un objet"]',
    'input[aria-label*="Objet"]',
    'input[id$="_SUBJECT"]',
    '[role="dialog"] input[aria-label*="Ajouter un objet"]',
    '[role="dialog"] input[placeholder*="Ajouter un objet"]',
    '[role="dialog"] input[aria-label*="Add a subject"]'
  ],
  saveDraftIndicator: [
    'text=/Saved to Drafts/i',
    'text=/Salvo em Rascunhos/i',
    'text=/Enregistré dans Brouillons/i',
    'text=/Enregistrement dans Brouillons/i',
    'text=/Saving to Drafts/i',
    'text=/Salvando em Rascunhos/i'
  ],
  sendButton: [
    '[role="dialog"] [role="button"][aria-label*="Envoyer"]',
    '[role="dialog"] [role="button"][aria-label*="Send"]',
    '[role="button"][aria-label*="Send"]',
    '[role="button"][aria-label*="Enviar"]',
    '[role="button"][aria-label*="Envoyer"]'
  ]
} as const;
