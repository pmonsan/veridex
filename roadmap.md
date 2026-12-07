# Roadmap
- [x] Lecture navigateur DOC, PPT et PPTX : provenance, import, assistant documentaire et tests réels
- [x] Synthèse visuelle des anomalies : aperçu, périmètre, pagination et téléchargement PNG avec preuves
- [x] Assistant Documents : choix conversation unique/multiple, historique privé, sélection des sources, réponses citées et tests
- [x] Lecture réelle PDF/XLSX/DOCX + extraction des faits par IA
- [x] Enquête IA réelle
- [x] Comptes utilisateurs + sauvegarde des dossiers
- [x] Fichiers acceptés jusqu'à 1 Go et analysés en entier (extraction par lots)
- [x] Barre de progression réelle pendant l'extraction (plus de blocage à 50 %)
- [x] Ouverture directe / rechargement d'un dossier : plus d'écran « introuvable »
- [x] Agents IA configurables : tri (suggestion/auto), enquête approfondie, rapport, questions, agents spécialisés

## Done — captures des pages sources
- Captures de pages dans le panneau de détail d'une anomalie : PDF rendus fidèlement (pdfjs, passage cité surligné), autres formats en vue reconstruite ; fichiers originaux sélectionnés une fois par session et jamais envoyés. Téléchargement individuel et côte à côte.
- Correctif : la FileList était vidée avant lecture (`event.target.value = ""` trop tôt) — copie des fichiers avant réinitialisation.
