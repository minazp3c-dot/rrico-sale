# RRICO Sale — CRM

CRM responsivo com dashboard, clientes, importação de planilhas, leads, funil Kanban, atividades, relatórios e envio de e-mail pelo Gmail.

## Publicação e sincronização
O site e as funções são publicados pela Netlify a partir da branch `main`. O login usa Netlify Identity; as funções validam a conta e armazenam os registros em Netlify Blobs com consistência forte. Os computadores conectados consultam novas alterações a cada dois segundos.

Por padrão, o acesso é permitido somente ao e-mail `minazp3c@gmail.com`. Para liberar outra conta, configure `RRICO_ALLOWED_EMAILS` nas variáveis de ambiente do projeto Netlify com os endereços separados por vírgula. Usuários autorizados recebem o papel `rrico-crm`; a API rejeita contas sem esse papel.

Na primeira publicação, habilite **Identity** nas configurações do projeto Netlify. Crie uma conta com o e-mail autorizado e use a mesma conta nos computadores que devem compartilhar o CRM.

## Migrar dados do endereço antigo
No CRM do GitHub Pages, abra **Configurações → Dados → Baixar backup JSON**. No novo endereço Netlify, entre na conta e use **Importar backup JSON**. A importação pede confirmação e substitui os dados atuais do espaço. Os dados locais do domínio GitHub não passam automaticamente para o domínio Netlify.

## Clientes e planilhas
Na área **Clientes**, é possível cadastrar, editar e excluir registros. A importação aceita `.xlsx`, `.xls` e `.csv`. Inclua uma linha de cabeçalho com pelo menos uma coluna `Nome`, `Cliente` ou `Contato`; `Empresa`, `E-mail`, `Telefone` e `Tipo` são opcionais. Linhas sem nome, com e-mail inválido ou já cadastrado são ignoradas.

## Gmail
O cliente OAuth atual está autorizado para `https://minazp3c-dot.github.io`. O novo endereço Netlify precisa ser adicionado aos endereços JavaScript autorizados do cliente OAuth no Google Cloud para que o envio pelo Gmail funcione nele. O consentimento Google permanece em modo de teste, então somente testadores cadastrados podem autorizar. Nunca coloque client secret ou refresh token no site.

## Repositório
Código: https://github.com/minazp3c-dot/rrico-sale

Netlify usa este repositório como fonte e hospeda o site, as funções e o armazenamento de dados. O repositório é público e contém somente o código; não salve registros de clientes ou tokens nele.
