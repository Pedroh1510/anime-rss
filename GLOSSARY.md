# anime-rss

Agrega lançamentos de anime de sites de torrent e os expõe como feed RSS para o Sonarr.

## Language

**Fonte**:
Site externo de onde lançamentos são extraídos (Erai, Nyaa).
_Avoid_: site, provider, extrator (quando se refere ao site)

**Lançamento**:
Um torrent publicado numa Fonte, identificado pelo seu conteúdo; o mesmo lançamento pode chegar por caminhos diferentes, com títulos e trackers diferentes, e continua sendo um só.
_Avoid_: torrent (para a linha do feed), release

**Varredura**:
Leitura periódica do feed de lançamentos recentes de uma Fonte, sem termo.
_Avoid_: scan (genérico), cron

**Busca por termo**:
Consulta a uma Fonte por um termo vindo do Sonarr, para alcançar lançamentos antigos (histórico).
_Avoid_: pesquisa, query

**Termo de busca**:
O nome da série que trouxe um Lançamento numa Busca por termo, guardado junto quando o título do Lançamento não traz esse nome; serve para achar o Lançamento de novo, sem mudar o título.
_Avoid_: prefixo, alias, tag

**Título ajustado**:
Título que o Torznab entrega ao Sonarr com a temporada escrita como `SNN`, quando o Lançamento só a traz como número ou ordinal depois do nome da série; o título original do Lançamento não muda.
_Avoid_: título corrigido, título normalizado

**Nome no Nyaa**:
Outro nome com que uma série da biblioteca aparece nos lançamentos (em geral o japonês), ligado à série do Sonarr; no Torznab vira o nome do Sonarr, e a busca pelo nome do Sonarr também traz os lançamentos com esse nome.
_Avoid_: alias, apelido, título alternativo

**Cooldown de termo**:
Período em que um mesmo termo não é buscado de novo na mesma Fonte.
_Avoid_: cache de busca

**Bloqueio da Fonte**:
Estado em que a Fonte recusou o acesso (ex.: firewall do site) e o sistema suspende toda requisição a ela até expirar.
_Avoid_: lock, ban, travamento

**Marcador de idioma**:
O que o Lançamento oferece em português ou inglês, anotado no título enviado ao Sonarr: Legenda PT-BR, Legenda EN ou Dublado PT-BR.
_Avoid_: tag de idioma, flag

**Legenda EN**:
Lançamento sem pt-BR mas com legenda em inglês, pelo título, pela descrição ou por ser de um grupo que legenda em inglês. Um "OV" sem Multi-Subs não tem legenda e nunca é Legenda EN.
_Avoid_: multi-sub, inglês

**Dublado PT-BR**:
Lançamento com áudio em português, pelo título ou pela linha de áudio da descrição.
_Avoid_: dual audio, dub

**Tamanho do lançamento**:
Tamanho total dos arquivos de um lançamento, como a Fonte informa.
_Avoid_: peso, size
