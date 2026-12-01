# RRICO Sale — MVP

CRM demonstrativo responsivo com dashboard, cadastro e edição de clientes, importação de planilhas, leads, funil Kanban, atividades, relatórios e assistente analítico local.

## Executar localmente
Basta abrir `index.html` no navegador. Não requer instalação ou build.

**Acesso demonstrativo**
- Usuário: `admin@rricosale.com.br`
- Senha: `rrico123`

> Importante: o login é apenas demonstrativo. Os dados ficam no `localStorage` do navegador. Não use dados pessoais ou comerciais reais nesta versão. Não existe autenticação segura, banco de dados central, sincronização entre usuários ou isolamento multiempresa ainda.

## Clientes e importação
Na área **Clientes**, é possível cadastrar, editar e excluir registros. A importação aceita `.xlsx`, `.xls` e `.csv`. Inclua uma linha de cabeçalho com pelo menos uma coluna `Nome`, `Cliente` ou `Contato`; as colunas `Empresa`, `E-mail`, `Telefone` e `Tipo` são opcionais. Linhas sem nome, com e-mail inválido ou e-mail já cadastrado são ignoradas.

## Envio pelo Gmail
O envio usa o fluxo OAuth do Google Identity Services e a Gmail API com permissão `gmail.send`; cada usuário autoriza sua própria conta Google e o token não é salvo entre sessões. Para ativar:

1. No Google Cloud Console, crie um projeto e habilite a Gmail API.
2. Configure a tela de consentimento OAuth e cadastre os usuários de teste, se o app estiver em modo de teste.
3. Crie um ID OAuth do tipo **Aplicativo da Web** e adicione `https://minazp3c-dot.github.io` como origem JavaScript autorizada.
4. No CRM, abra **Configurações**, informe o OAuth Client ID e salve. O ID pode ficar no navegador; não coloque client secret, chave de serviço ou refresh token no site.
5. Em **Clientes → Enviar e-mail**, escreva a mensagem e autorize o Gmail quando solicitado.

O primeiro envio só funciona depois que o Gmail API e o OAuth Client ID estiverem configurados no Google Cloud. O cliente OAuth em modo de teste pode autorizar apenas os usuários cadastrados na tela de consentimento.

## Repositório e publicação
Repositório: https://github.com/minazp3c-dot/rrico-sale

O workflow em `.github/workflows/pages.yml` publica o site no GitHub Pages quando há alterações na branch `main`. Na primeira publicação, abra **Settings → Pages** e selecione **GitHub Actions** em **Build and deployment**. Depois, acompanhe a execução na aba **Actions**.

Endereço esperado: https://minazp3c-dot.github.io/rrico-sale/

## Próxima etapa de produção
Para transformar o MVP em sistema multiempresa real:
- Supabase Auth para login, recuperação de senha e convites.
- PostgreSQL para dados compartilhados e sincronizados.
- Row Level Security (RLS) em todas as tabelas por `organization_id`.
- Funções de servidor para operações privilegiadas e chamadas de IA.
- Segredos e chaves de API somente no backend; nunca no JavaScript público.
- Integração com provedor de IA para RRICO AI.
- Testes de segurança, backups e política de privacidade.

GitHub Pages hospeda apenas arquivos estáticos. Não é o backend do CRM. O login e os dados desta demonstração são públicos no código e ficam somente no navegador; não use informações reais.
