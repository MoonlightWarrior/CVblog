# {{ "/assets/css/base.css" | versioned }} adds a short hash of the file to its address,
# so a browser never shows a new page with an old stylesheet.
require "digest"

module Versioned
  def versioned(path)
    file = File.join(@context.registers[:site].source, path)
    "#{path}?v=#{Digest::MD5.file(file).hexdigest[0, 8]}"
  end
end

Liquid::Template.register_filter(Versioned)
