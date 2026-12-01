# RRICO Sale — MVP

CRM demonstrativo com interface responsiva, dashboard, clientes, leads, funil Kanban, atividades, relatórios e assistente analítico local.

## Executar localmente
Basta abrir `index.html` no navegador. Não requer instalação ou build.

**Acesso demonstrativo**
- Usuário: `admin@rricosale.com.br`
- Senha: `rrico123`

> Importante: o login é apenas demonstrativo. Os dados ficam no `localStorage` do navegador. Não use dados pessoais ou comerciais reais nesta versão. Não existe autenticação segura, banco de dados central, sincronização entre usuários ou isolamento multiempresa ainda.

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
