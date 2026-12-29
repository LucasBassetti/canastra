# Canastra — Regras

Documento de referência do jogo. O motor do jogo (validação de jogadas e pontuação) segue exatamente o que está aqui. Se uma regra mudar, muda aqui primeiro.

## 1. Visão geral

- 4 jogadores em 2 duplas. Parceiros jogam um de frente pro outro (as jogadas alternam entre os times).
- O jogo tem várias rodadas. Ao fim de cada rodada os pontos são somados ao placar de cada dupla.
- Ganha a dupla que tiver **5000 pontos ou mais** no fim de uma rodada.
  - Se as duas passarem de 5000 na mesma rodada, ganha a que tiver mais pontos.
  - Empate exato acima de 5000: joga-se mais uma rodada.

## 2. Baralho e distribuição

- 2 baralhos completos + 2 jokers (coringões) = **106 cartas**.
- Cada jogador recebe **15 cartas** (60 no total).
- As 46 restantes formam o **monte** (compra), virado pra baixo.
- O **lixo** (pilha de descarte) começa vazio. Nenhuma carta é virada.
- Quem dá as cartas muda a cada rodada, em sentido horário. Começa jogando quem está à esquerda de quem deu.

## 3. Cartas

### 3.1 Valor das cartas

| Carta             | Pontos |
| ----------------- | ------ |
| 3, 4, 5, 6, 7     | 5      |
| 8, 9, 10, J, Q, K | 10     |
| 2                 | 10     |
| Ás                | 15     |
| Joker             | 20     |

O valor é o mesmo pra cartas na mesa (soma) e na mão (desconta).

### 3.2 Coringas

- **Coringa**: qualquer 2.
- **Coringão**: Joker.
- Os dois podem substituir qualquer carta numa sequência.
- **2 na posição natural não conta como coringa.** Ex.: em `A♥ 2♥ 3♥`, o 2♥ está no lugar certo e no naipe certo, então funciona como carta normal e o jogo continua limpo.
- Um 2 de outro naipe, ou um 2 fora da posição dele, é coringa. Ex.: em `A♥ 2♠ 3♥`, o 2♠ é coringa.

### 3.3 Ás

- O Ás pode ser baixo (`A 2 3`) ou alto (`Q K A`).
- A sequência não dá volta: `K A 2` não vale.
- Sequência mais longa possível: `A 2 3 … Q K A` (14 cartas).

## 4. Jogos (sequências)

- Só existem **sequências**: cartas do **mesmo naipe** em ordem. Não existe trinca de cartas iguais.
- Mínimo de **3 cartas** pra baixar um jogo.
- Cada jogo pode ter **no máximo 1 coringa** (2 fora de posição ou Joker).
- Um jogo precisa ter pelo menos 2 cartas naturais.
- Jogos baixados ficam na mesa da dupla. Qualquer um dos dois parceiros pode acrescentar cartas nos jogos da dupla.
- A dupla pode ter vários jogos do mesmo naipe.
- Não dá pra juntar dois jogos já baixados, nem mexer em jogos do time adversário.

### 4.1 Tipos de jogo

| Tipo               | Definição                                      | Bônus    |
| ------------------ | ---------------------------------------------- | -------- |
| Jogo limpo         | Sequência sem coringa, com menos de 7 cartas   | —        |
| Jogo sujo          | Sequência com 1 coringa, com menos de 7 cartas | —        |
| **Canastra limpa** | 7+ cartas, sem coringa                         | **+500** |
| **Canastra suja**  | 7+ cartas, com 1 coringa                       | **+250** |

- O bônus soma com o valor das cartas do jogo. Ex.: canastra limpa de 7 cartas que somam 60 vale 560.
- A dupla **sempre precisa ter pelo menos um jogo limpo** na mesa. Não dá pra baixar só jogos sujos, nem sujar o único jogo limpo da dupla.
- É permitido colocar um coringa num jogo limpo. Ele vira sujo (e uma canastra limpa vira suja). O app avisa antes de confirmar.

### 4.2 Mover o coringa

- Num jogo sujo, o coringa pode mudar de posição **dentro do mesmo jogo**, desde que a sequência continue válida.
- Uso típico: colocar a carta natural no lugar do coringa e mandar o coringa pra uma das pontas.
  - Ex.: `5♦ 6♦ 🃏 8♦ 9♦` (Joker no lugar do 7♦). Quem tem o 7♦ coloca ele no meio, e o Joker vai pra ponta: `🃏 5♦ 6♦ 7♦ 8♦ 9♦` (Joker como 4♦) ou `5♦ 6♦ 7♦ 8♦ 9♦ 🃏` (Joker como 10♦).
- O coringa **nunca volta pra mão** e nunca passa pra outro jogo.
- O jogo continua sujo depois de mover o coringa. Exceção: se o coringa for um 2 e for parar na posição natural dele, no mesmo naipe, ele deixa de ser coringa e o jogo vira limpo (seção 3.2). Ex.: `3♥ 2♥ 5♥` (2♥ no lugar do 4♥) + 4♥ → `2♥ 3♥ 4♥ 5♥`, limpo.
- Um 2 do mesmo naipe usado como coringa fica na ponta de baixo do jogo quando dá, perto do lugar natural dele. Ex.: `4♥ 5♥ 6♥` + 2♥ fica `2♥ 4♥ 5♥ 6♥` (2♥ no lugar do 3♥). Quando o 3♥ entrar, o 2♥ volta pro lugar natural e o jogo fica limpo. O Joker e o 2 de outro naipe vão pra ponta de cima.
- **Canastra suja não vira limpa.** Depois que um jogo sujo chega a 7 cartas ou mais (canastra suja), ele continua sujo para sempre, mesmo que o coringa seja um 2 do naipe e a carta natural entre no jogo. O 2 continua valendo como coringa e vai pra uma das pontas.

Exemplos:

- `3♣ 4♣ 5♣ 6♣ 7♣ 8♣ 9♣` → canastra limpa.
- `A♥ 2♥ 3♥ 4♥ 5♥ 6♥ 7♥` → canastra limpa (2♥ na posição natural).
- `5♦ 6♦ 🃏 8♦ 9♦ 10♦ J♦` → canastra suja (Joker no lugar do 7♦).
- `9♠ 10♠ J♠ 2♣ K♠ A♠ 🃏` → inválido (2 coringas).

## 5. A vez de cada jogador

Na sua vez, o jogador faz, nesta ordem:

1. **Pegar**: compra 1 carta do monte **ou** pega o lixo inteiro (seção 6).
2. **Baixar** (opcional): baixa jogos novos e/ou acrescenta cartas nos jogos da dupla.
3. **Descartar**: coloca 1 carta da mão no lixo. Pode ser a mesma carta que acabou de comprar.

O descarte é opcional só quando o jogador bate (seção 7).

### 5.1 Primeira vez da rodada

O lixo começa vazio, então quem joga primeiro compra do monte. Se não quiser a carta comprada, pode descartá-la (ela abre o lixo) e comprar outra do monte. Depois segue a vez normal: baixa se quiser e descarta. Isso vale só pra primeira jogada da rodada. No app, descartar a carta comprada já compra a outra.

## 6. Abertura e pegar o lixo

### 6.1 Mínimo de abertura

A primeira vez que uma dupla baixa jogos na rodada (abrir o jogo), os jogos baixados naquele turno precisam somar um mínimo de pontos. O mínimo depende do placar da dupla no começo da rodada:

| Placar da dupla            | Mínimo pra abrir |
| -------------------------- | ---------------- |
| até 1499 (inclui negativo) | 80               |
| 1500 a 2999                | 100              |
| 3000 ou mais               | 120              |

- O mínimo vale pra abertura feita só com cartas da mão e pra abertura pegando o lixo.
- Conta só o valor das cartas baixadas naquele turno. Bônus de canastra não conta.
- Depois que um parceiro abriu, a dupla não precisa mais cumprir mínimo nessa rodada.

### 6.2 Pegar o lixo

O jogador pode pegar o lixo em vez de comprar do monte. Quem pega leva **o lixo todo**. Condições:

- **Lixo travado**: se a carta de cima for um **2**, um **Joker** ou um **3 preto** (3♠ ou 3♣), ninguém pode pegar o lixo. Ele destrava quando alguém descarta outra carta por cima. Por isso descartar essas cartas não tem risco.
- A **carta de cima** do lixo tem que ser usada na hora, num **jogo limpo**:
  - num jogo novo, com pelo menos 2 cartas da mão, sem coringa; **ou**
  - acrescentada **sozinha** na ponta de um jogo limpo que a dupla já tem na mesa (o jogo continua limpo). Depois dela, cartas da mão podem continuar o jogo.
  - Ex.: a dupla tem `2♥ 3♥ 4♥` (limpo) na mesa. Se o lixo tem A♥ ou 5♥ em cima, dá pra pegar.
  - Carta da mão não serve de ponte: com `3♣ 4♣ 5♣ 6♣` na mesa, A♣ no lixo e 2♣ na mão, **não** dá pra pegar (o A♣ não encaixa sozinho no jogo).
- A carta de cima nunca pode entrar como coringa nem num jogo sujo.
- O jogo que recebeu a carta de cima fica limpo até o fim dessa vez: não dá pra colocar coringa nele no mesmo turno em que pegou o lixo. Na próxima vez do jogador (ou na vez do parceiro) o coringa já pode entrar.
- **Se a dupla ainda não abriu**: os jogos baixados nesse turno (com a carta de cima do lixo) precisam bater o mínimo da seção 6.1. As outras cartas do lixo vão pra mão só depois que a abertura é validada, e não contam pro mínimo.
- **Se a dupla já abriu**: basta usar a carta de cima num jogo limpo. Não tem mínimo.

Depois de pegar, o jogador segue a vez normal: pode baixar mais jogos e descarta.

## 7. Bater

**Bater** é terminar com zero cartas na mão. A rodada acaba na hora.

- Só pode bater se a dupla tiver **pelo menos 1 canastra limpa** na mesa (pode ser formada no mesmo turno).
- Pode bater baixando todas as cartas, sem descartar, ou descartando a última carta.
- Sem canastra limpa, nenhuma jogada pode deixar a mão vazia: o jogador tem que ficar com pelo menos 1 carta depois do descarte.
  - Por isso, quem pega o lixo sem ter canastra limpa precisa terminar a pegada com pelo menos 2 cartas na mão: uma pra descartar e uma pra ficar.

## 8. Fim da rodada e pontuação

A rodada termina de dois jeitos: alguém bate, ou o monte acaba.

Definições usadas abaixo:

- **Mesa** = soma do valor das cartas nos jogos da dupla + bônus das canastras (+500 limpa, +250 suja).
- **Mão** = soma do valor das cartas que sobraram na mão.

### 8.1 Alguém bateu

**Dupla que bateu**:

```
pontos = mesa + 250 (bônus de bater) − mão do parceiro
```

**Dupla adversária**:

- Tem pelo menos 1 canastra limpa: `pontos = mesa − mão dos dois jogadores`
- Não tem canastra limpa: `pontos = −250` (mesa e mão são ignoradas)

### 8.2 O monte acabou

Quem compra a última carta do monte joga a vez normal (pode baixar e descarta). A partir daí, com o monte vazio, cada jogador na sua vez escolhe:

- **pegar o lixo**, se puder (seção 6.2), e jogar a vez normal; ou
- **encerrar a rodada**.

A rodada acaba quando alguém encerra (ou bate). Se o lixo não puder ser pegado, a única opção é encerrar.

- Dupla com pelo menos 1 canastra limpa: `pontos = mesa` (a mão **não** é descontada).
- Dupla sem canastra limpa: `pontos = −250`.
- Se **nenhuma** das duas tem canastra limpa: as duas fazem **−250**.

### 8.3 Exemplo

Dupla A bate. Na mesa ela tem uma canastra limpa de 7 cartas (60 pts de cartas + 500) e um jogo de 4 cartas (30 pts). O parceiro de quem bateu ficou com 3 cartas na mão (25 pts).

`A = 60 + 500 + 30 + 250 − 25 = 815`

Dupla B tem uma canastra suja (70 + 250) e nenhuma limpa → `B = −250`.

Se B tivesse uma canastra limpa (65 + 500) e 40 pts nas duas mãos → `B = 65 + 500 − 40 = 525`.
