# RRICO Sale CRM

CRM web responsivo com clientes, importação Excel, leads, funil Kanban, atividades, relatórios, contas de usuários e envio de e-mail pelo Gmail.

## Aplicação

- `npm run build` monta a pasta `dist`.
- `npm start` inicia o servidor Node.js na porta informada por `PORT` (padrão `3000`).
- O servidor Express entrega a interface e a API no mesmo domínio.
- O PostgreSQL guarda contas, sessões e registros compartilhados do CRM.
- A sincronização entre computadores consulta a API a cada dois segundos.

## Variáveis de ambiente

Configure-as no painel Campos Cloud; não salve valores secretos no repositório:

- `DATABASE_URL`: conexão PostgreSQL fornecida pela Campos Cloud.
- `SESSION_SECRET`: segredo longo e aleatório para assinar as sessões.
- `CRM_INITIAL_ADMIN_PASSWORD`: senha inicial com pelo menos 12 caracteres, usada somente na criação do primeiro administrador.
- `CRM_OWNER_EMAIL`: opcional; padrão `minazp3c@gmail.com`.
- `NODE_ENV`: `production`.
- `PORT`: porta atribuída pela Campos Cloud (o app também aceita a variável automaticamente).

O primeiro início cria o administrador. As contas externas são criadas em **Configurações → Contas de usuários externos**. O administrador deve definir uma senha nova para cada conta, pois senhas do Netlify não são exportáveis para este sistema.

## Migração de dados

No CRM antigo, baixe um arquivo em **Configurações → Dados → Baixar backup JSON**. Depois que o novo administrador entrar, use **Importar backup JSON** para gravar os registros no PostgreSQL compartilhado. A importação substitui os registros atuais do espaço, então faça o backup e confira o arquivo antes de importá-lo.

O arquivo contém dados de clientes e deve ser transferido apenas para o projeto Campos Cloud da RRICO Sale. Não faça commit desse arquivo no GitHub.

## Gmail

O envio usa o OAuth Client ID público existente. Depois que o subdomínio Campos Cloud for definido, adicione a nova origem HTTPS aos endereços JavaScript autorizados do cliente OAuth no Google Cloud. O consentimento permanece em modo de teste; somente testadores cadastrados podem autorizar. Nunca publique client secret, chave de serviço ou refresh token.

## Repositório

https://github.com/minazp3c-dot/rrico-sale
