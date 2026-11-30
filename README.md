# Rede Infinity simulada (M540 + Central)

Simulação para formação de técnicos. Não é software Dräger nem um equipamento real.

## Ficheiros
- `index.html`: a **Central**, que é o painel principal e se projeta. A tecla **M** (ou o botão "Conectar monitores") mostra os QR codes das camas 1 a 12; volta a carregar em M ou em Esc para fechar. As camas já conectadas aparecem marcadas.
- `acp.html?cama=N`: o **ACP** conectado ao M540 da cama N. Os QR codes para o ACP da cama 1 e da cama 2 aparecem também com a tecla M. O botão Alarms do ACP gera alarmes no M540, e Audio pause, Standby e Start NIBP atuam no monitor. O que se faz no M540 aparece logo no ACP.
- `mpw.html`: o **Mobile Patient Watch**. A tecla **P** na Central mostra o QR. A vista geral mostra só os parâmetros de todas as camas; ao tocar numa cama vês as curvas e os valores, e mudas de cama com ‹ ›, com as setas do teclado ou deslizando o dedo. Os alarmes tocam, mas não se pausam nem desligam a partir daqui.
- `alarmes.html`: a **central de alarmes**. A tecla **A** na Central abre-a no mesmo ecrã, e voltar a carregar em A regressa à Central principal (ela continua a funcionar escondida). Começa desativada. Ativa, é a única que toca, e os M540, os ACP, o Patient Watch e a Central ficam só com sinais visuais, com o aviso "Som na central de alarmes". Desativada (botão ou tecla L), ou se ficar desconectada durante 4 s, o som volta a cada aparelho.
- `gateway.html`: a **Gateway**, com aspeto de captura de rede. Mostra os pacotes que passam: o tráfego UDP dos monitores (protocolo proprietário, ilegível), as mensagens HL7 ORU^R01 enviadas ao software clínico e os ACK que ele devolve. Ao clicar num pacote vês as camadas (Ethernet, IP, TCP, MLLP, segmentos HL7) e os bytes em hexadecimal. Se o software clínico não responder, aparecem retransmissões a vermelho e depois o pacote é dado como perdido. Tem filtro (hl7, udp, tcp, ip.addr==…), botões para iniciar e parar o envio e um intervalo de 10 s para demonstração. QR na tecla **M** da Central.
- `clinico.html`: o **software clínico**. Planta da UCI 1 com um cartão por cama (nome, número do doente, tempo desde a primeira mensagem, hora da última). Tocar num cartão abre as tendências de HR, SpO₂, NIBP e RR (15 min, 1 h, 4 h ou tudo), a folha de registo minuto a minuto e a última mensagem HL7. Se a Gateway parar, aparece um aviso e as tendências ficam com um buraco. QR na tecla **M** da Central.
- No M540, toca no nome do doente na barra de cima (ou Menu > Dados do doente) para escrever o nome e o ID. O nome aparece na barra azul da cama na Central e em todos os outros aparelhos.
- `monitor.html?cama=N`: o telemóvel passa a ser o M540 da cama N. É panorâmico e usa-se com o telemóvel deitado. Teclas: Menu (gerar alarmes), Alarms (pausa de 2 min), Standby, Review (histórico), View 1/2, Code, Discharge e Record.
- A Central começa vazia e cada monitor aparece quando se liga. Tem histórico de alarmes, som próprio e o botão "Camas de demonstração" para ensaiar sem telemóveis. (`central.html` só reencaminha para `index.html`.)
- `common.js`: conexão em tempo real, sons de alarme, modelo do doente e curvas.
- `config.js`: dados do Supabase.
- `sim.css`: aspeto visual.

## Pôr a funcionar com Supabase (cerca de 10 min)
1. Cria um projeto novo em supabase.com.
2. Em **Project Settings → API**, copia o *Project URL* e a chave *anon public* para o `config.js`.
3. Em **Realtime → Settings**, confirma que o acesso público aos canais está permitido. Não é preciso criar tabelas, porque tudo passa por canais *broadcast*.
4. Põe a pasta num repositório GitHub e ativa o **GitHub Pages** (Settings → Pages → branch main, pasta raiz).
5. Abre o endereço do Pages no projetor, carrega em M e pede a cada técnico que leia o código da sua cama.

Sem `config.js` preenchido, funciona em **modo local**: o monitor e a central só comunicam entre separadores do mesmo browser. Serve para ensaiar.

## Notas
- O som só arranca depois do toque em "Conectar monitor" (regra dos browsers). No iPhone, o interruptor de silêncio pode cortar o som.
- Os sons seguem os padrões da norma IEC 60601-1-8: 10 pulsos para prioridade alta, 3 para média e 2 para baixa. Não são os sons originais da Dräger.
- Se um monitor deixar de enviar dados durante 5 s, a central mostra "Sem comunicação". Esta é a base para os exercícios de bloqueio de ligações.
- O ecrã fica aceso através da Wake Lock API, nos browsers que a suportam.


## iPhone sem barras do Safari
No Safari não é possível esconder a barra de endereço por código. Abre o QR, toca em Partilhar > Adicionar ao ecrã principal e abre pelo ícone (ex.: "M540 Cama 3"): a página fica em ecrã inteiro e guarda a cama. O monitor mostra esta dica só no iPhone.

## Consola do formador (erros da parte 3)

Abre `index.html#formador` (ou `consola.html`) num portátil ou telemóvel do formador. Cada cartão ativa e repõe um erro numa cama escolhida, mostra o que a sala deve ver e como se resolve, e marca "Resolvida pela sala ✓" quando a correção chega.

Causas alinhadas com o troubleshooting do DrägerGPT. No monitor, tudo se corrige em Menu › System Setup › Service › Network Setup (Settings 1, 2 e 3).

| Erro | Causa | Onde se corrige |
|---|---|---|
| 1. M540 não aparece na central (ICS) | Enable ICS = Off | Settings 2 › Enable ICS = On, depois "Desencaixar e encaixar no M500" |
| | Care unit errada (UCI 2) | Settings 1 › Care unit = UCI 1 |
| | IP fora da sub-rede (10.20.2.x) | Settings 1 › IP address 10.20.1.(100+cama) |
| 2. Sem dados no software clínico | Doente sem ID: ACK AE (PID-3 em falta) | Monitor › nome do doente › ID |
| | Bed label "Cama 3" em vez de "Cama 03" | Settings 1 › Bed label |
| | Cama fora do mapeamento HL7 | Gateway › "Mapeamento HL7" |
| 3. "Não monitorizado pela central" estando na central | Network mode = Manual | Settings 2 › Automatic |
| | IP duplicado (IP de outra cama) | Settings 3 › Verificar IP duplicado; Settings 1 › IP |
| | Switch bloqueia multicast | Só o formador repõe |
| | NTP errado (+7 min) | Settings 3 › NTP 10.20.0.1 |

Pôr Offline detection = Off esconde o aviso, mas a consola mostra que o erro não está resolvido.

A central envia a cada 2 s uma mensagem de supervisão (`sup`) com as camas que vê e a sua hora; o monitor mostra o aviso técnico se não a recebe ou se a hora dele difere mais de 30 s.

## Ensaios numa sala separada
Junta `?sala=nome` ao endereço de cada página (ex.: `consola.html?sala=ensaio`, `monitor.html?cama=3&sala=ensaio`) para ensaiar sem mexer na sessão da formação.

Enable ICS: Off tira o monitor da central logo ao guardar. On só tem efeito depois de "Desencaixar e encaixar no M500".

## Parte 1: IA na Dräger (ia.html)

Apresentação de 16 cenas, no layout dos Global Services: IA na Dräger (myAI Days 2026) e porque é que os equipamentos conectados contam. Avança com clique, setas, Espaço ou deslizar; escala para encher o ecrã. A última cena abre a Central; na Central, a tecla I (ou o botão "Parte 1: IA") abre a apresentação.
