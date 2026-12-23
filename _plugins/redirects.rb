# Makes one page with _layouts/redirect.html for each entry of _data/redirects.yml.
module Redirects
  class Generator < Jekyll::Generator
    def generate(site)
      (site.data["redirects"] || []).each do |entry|
        site.pages << Jekyll::PageWithoutAFile.new(site, site.source, entry["from"], "index.html").tap do |page|
          page.data.merge!(entry, "layout" => "redirect", "permalink" => entry["from"], "sitemap" => false)
        end
      end
    end
  end
end
