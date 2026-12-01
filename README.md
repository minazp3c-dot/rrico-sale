# RRICO Sale — MVP

CRM demonstrativo responsivo com dashboard, cadastro e edição de clientes, importação de planilhas, leads, funil Kanban, atividades, relatórios e assistente analítico local.

## Executar localmente
Basta abrir `index.html` no navegador. Não requer instalação ou build.

**Acesso demonstrativo**
- Usuário: `admin@rricosale.com.br`
- Senha: `rrico123`

> **Sincronização online:** a interface já oferece login/conta Supabase e atualização em tempo real. Para ativá-la, ainda é necessário criar um projeto Supabase, executar `SUPABASE_SCHEMA_STARTER.sql` no SQL Editor e configurar a URL do projeto e a chave publishable. Até isso ser feito, o acesso demonstrativo continua local e não sincroniza entre computadores. A senha demonstrativa está no código e não deve ser usada para dados reais.

## Clientes e importação
Na área **Clientes**, é possível cadastrar, editar e excluir registros. A importação aceita `.xlsx`, `.xls` e `.csv`. Inclua uma linha de cabeçalho com pelo menos uma coluna `Nome`, `Cliente` ou `Contato`; as colunas `Empresa`, `E-mail`, `Telefone` e `Tipo` são opcionais. Linhas sem nome, com e-mail inválido ou e-mail já cadastrado são ignoradas.

## Envio pelo Gmail
O fluxo OAuth do Google Identity Services e a Gmail API estão configurados no projeto Google Cloud `rrico-sale`. O cliente Web autoriza apenas a origem `https://minazp3c-dot.github.io`; o único escopo solicitado é `gmail.send`, que permite enviar mensagens em nome da conta que autorizar o CRM. O token fica somente na memória da sessão do navegador.

O Client ID público já vem configurado no CRM. Para enviar, abra **Clientes → Enviar e-mail**, escreva a mensagem e autorize o Gmail quando solicitado. O consentimento Google está em modo de teste: apenas usuários adicionados à lista de testadores podem autorizar. No momento, a conta proprietária do projeto está cadastrada como testadora. Outros testadores devem ser adicionados em **Google Auth Platform → Público-alvo** no projeto.

Não coloque client secret, chave de serviço ou refresh token no site. Para liberar o OAuth a usuários além da lista de testes, será necessário concluir a revisão/publicação do app no Google.

## Repositório e publicação
Repositório: https://github.com/minazp3c-dot/rrico-sale

O workflow em `.github/workflows/pages.yml` publica o site no GitHub Pages quando há alterações na branch `main`. Na primeira publicação, abra **Settings → Pages** e selecione **GitHub Actions** em **Build and deployment**. Depois, acompanhe a execução na aba **Actions**.

Endereço esperado: https://minazp3c-dot.github.io/rrico-sale/

## Ativar a sincronização entre computadores
1. Crie um projeto Supabase e confirme a URL do projeto e a chave **publishable**.
2. No projeto, execute todo o arquivo `SUPABASE_SCHEMA_STARTER.sql` no SQL Editor. Ele cria as tabelas, políticas RLS e publicação Realtime. Em **Authentication → URL Configuration**, configure como Site URL `https://minazp3c-dot.github.io/rrico-sale/` e permita esse mesmo endereço nos Redirect URLs para a confirmação de e-mail.
3. No CRM publicado, configure a URL e a chave publishable em **Configurações → Espaço compartilhado**. Como essa configuração ainda não está embutida no site, repita em cada computador.
4. Crie uma conta sincronizada e entre com a mesma conta em cada computador. O primeiro acesso cria um espaço privado para essa conta.
5. Se esse navegador já tiver dados locais e o espaço estiver vazio, o CRM pedirá confirmação antes de importá-los.

O site usa somente a chave publishable; a segurança depende das políticas RLS do banco. Nunca coloque uma chave `secret` ou `service_role` no JavaScript. GitHub Pages hospeda os arquivos estáticos; Supabase fornece autenticação, banco e eventos em tempo real. Veja [chaves do Supabase](https://supabase.com/docs/guides/getting-started/api-keys), [segurança dos dados](https://supabase.com/docs/guides/database/secure-data) e [Realtime](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes).

A versão demonstrativa local usa credenciais incluídas no código e não é apropriada para dados reais. Não use dados pessoais ou comerciais até o Supabase estar configurado e a conta sincronizada estar ativa.
