# Backlog

Itens levantados no pente fino de 2026-12-30. Mais urgente primeiro.

## Bugs

### Lançamento duplicado por espaço no começo do título
- **Onde:** `src/domain/extractor/nyaa.service.ts:80`.
- **Causa:** sem termo de busca, `${query}` vira o texto `"undefined"`; o título não o contém, então recebe `"" + " "` na frente. O upsert usa o título como chave, e o mesmo lançamento entra duas vezes (com e sem espaço).
- **Tamanho (2026-12-30):** 32.458 de 82.549 títulos começam com espaço; 1.959 pares duplicados; 3.807 magnets repetidos. Continua acontecendo.
- **Efeito:** RSS e Torznab entregam o mesmo lançamento duas vezes ao Sonarr.
- **Correção:** só prefixar quando houver `query`; limpar o banco (apagar a cópia com espaço quando existe a sem espaço, e tirar o espaço das demais).

### Entidade HTML não convertida no título
- **Exemplo:** `[Judas] Kashita Maryoku wa &#34;Revo Barai&#34; ...`; no feed sai `&amp;#34;`.
- **Tamanho (2026-12-30):** 362 títulos, a maioria do grupo Judas (`&#34;`) e títulos com apóstrofo (`&#39;`).
- **Efeito:** o Sonarr lê `&#34;` literal e pode não reconhecer a série.
- **Correção:** decodificar entidades ao ler o XML do Nyaa (opção do parser ou decode explícito) e corrigir os títulos já gravados.

## Dependências
- PRs do Dependabot abertos há semanas: #119 e #114 (`cron-parser`, `bullmq`, `semver`, corrigem alertas médios), #110, #100 (node 26, desde 2026-10-23), #91 (handlebars, desde 2026-10-12), #111.
- Alertas de `domutils`: ignorados até 2027-01-22 (regra de maturidade de 7 dias).
