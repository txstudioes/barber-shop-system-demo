-- Migracao TX Studio site oficial -> TX dentro da Kora (17/12/2026).
-- Nao tira site antigo do ar; Lucas avalia antes de aposentar.
update public.shops set
 segment='Criação de sites', city='Serra/ES',
 description='Crio sites para pequenos negócios: vitrine, catálogo, agendamento e pedido direto no WhatsApp. Site Completo a partir de R$ 349, domínio incluído.',
 hero_title='Seu negócio merece um site de verdade',
 brand_color='#047857', whatsapp='5527997903469', instagram='lctx_santos',
 benefits='[{"title":"Domínio próprio incluído","text":"Registrado no seu nome, já no valor do site."},{"title":"Painel do dono","text":"Você muda preço, produto e serviço sozinho."},{"title":"Até 2x sem juros","text":"Sem mensalidade para manter o site no ar."},{"title":"Até 10 dias úteis","text":"Após você enviar o material completo."}]'::jsonb,
 custom_text_title='TX Studio + Kora, uma equipe só',
 custom_text='Site Completo a partir de R$ 349, domínio incluído, até 2x sem juros e 30 dias de correção de erros. A Kora, sistema afiliado, custa R$ 124,90/mês ou R$ 1.124,90/ano por empresa e está em validação.',
 units='[{"name":"TX Studio · Serra/ES","address":"Atendimento online"}]'::jsonb,
 visibility=coalesce(visibility,'{}'::jsonb)||'{"customText":true,"benefits":true,"contact":true,"booking":true,"services":true,"professionals":true}'::jsonb
where slug='tx-studio';
update public.services s set description='Reunião online para entender o negócio e montar o Site Completo: vitrine, catálogo ou agendamento, pedido no WhatsApp, painel do dono e domínio próprio incluído. A partir de R$ 349, até 2x sem juros.'
from public.shops sh where s.shop_id=sh.id and sh.slug='tx-studio' and s.name ilike '%briefing%';
update public.services s set description='Reunião online para conhecer a Kora, sistema afiliado à TX Studio: vitrine própria, agendamento e pedido online, painel do dono, profissionais e PDF de clientes. R$ 124,90/mês ou R$ 1.124,90/ano, em validação.'
from public.shops sh where s.shop_id=sh.id and sh.slug='tx-studio' and s.name ilike '%Kora%';
